// ==========================================
// 実験パラメータ設定（必要に応じて変更）
// ==========================================
const CONFIG = {
  // 休憩画面の秒数（プロトタイプ確認用に10秒に設定。本番では 60000 (=60秒) 等に変更してください）
  BREAK_DURATION_MS: 10000,
  // カウンターバランスの定義（A: UD統一, B: 感情一致, C: 感情不一致）
  CONDITION_MAP: {
    A: "UD",
    B: "Match",
    C: "Mismatch"
  },
  // 感情不一致（Mismatch）条件用の感情置換テーブル
  MISMATCH_SHIFT: {
    neutral: "neutral",
    joy: "sadness",
    sadness: "joy",
    anger: "fear",
    fear: "anger",
    trust: "disgust",
    disgust: "trust",
    surprise: "sadness",
    anticipation: "fear"
  }
};

// グローバル変数（被験者情報と計測ログ保持用）
let experimentState = {
  participantId: "",
  orderPattern: "ABC",
  trialLogs: [],
  surveyResult: {}
};

// URLパラメータの取得（例: ?pid=P01&order=BCA）
const urlParams = new URLSearchParams(window.location.search);
const paramPid = urlParams.get("pid");
const paramOrder = urlParams.get("order");

// 課題文HTMLの生成関数
function buildTextHTML(segments, condition) {
  return segments.map(seg => {
    let emoClass = "emo-neutral";
    if (condition === "Match") {
      emoClass = `emo-${seg.emotion}`;
    } else if (condition === "Mismatch") {
      const shifted = CONFIG.MISMATCH_SHIFT[seg.emotion] || "neutral";
      emoClass = `emo-${shifted}`;
    }
    return `<span class="${emoClass}">${seg.text}</span>`;
  }).join("");
}

// 文字数カウント関数
function countChars(segments) {
  return segments.reduce((sum, seg) => sum + seg.text.length, 0);
}

// CSV生成＆ダウンロード関数
function downloadCSV() {
  const headers = [
    "participant_id",
    "order_pattern",
    "trial_index",
    "condition",
    "text_id",
    "char_count",
    "reading_time_ms",
    "cpm",
    "score_total",
    "score_literal",
    "score_inference",
    "eval_readability",
    "eval_comprehension",
    "eval_fatigue",
    "rank_comprehension",
    "free_comment"
  ];

  const rows = experimentState.trialLogs.map((log, idx) => {
    const cond = log.condition; // "UD", "Match", "Mismatch"
    const s = experimentState.surveyResult;

    const readability = s[`readability_${cond}`] || "";
    const comprehension = s[`comprehension_${cond}`] || "";
    const fatigue = s[`fatigue_${cond}`] || "";
    const rank = s[`rank_${cond}`] || "";
    // 自由記述は1行目に格納（改行・ダブルクォーテーションをエスケープ）
    const comment = idx === 0 && s.free_comment
      ? `"${String(s.free_comment).replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`
      : '""';

    return [
      log.participant_id,
      log.order_pattern,
      log.trial_index,
      log.condition,
      log.text_id,
      log.char_count,
      log.reading_time_ms,
      log.cpm,
      log.score_total,
      log.score_literal,
      log.score_inference,
      readability,
      comprehension,
      fatigue,
      rank,
      comment
    ].join(",");
  });

  // Excelで文字化けしないようBOM付きUTF-8で出力
  const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = `result_${experimentState.participantId || "test"}_${Date.now()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// メイン処理：JSON読み込みとjsPsychタイムライン構築
async function initExperiment() {
  // Webフォントの読み込み完了を待機（描画ラグ防止）
  await document.fonts.ready;

  // tasks.json の読み込み
  const response = await fetch("tasks.json");
  const taskData = await response.json();

  const jsPsych = initJsPsych({
    display_element: "jspsych-target"
  });

  const timeline = [];

  // ------------------------------------------
  // [1] 実験設定・ID入力画面（URLパラメータがない場合）
  // ------------------------------------------
  if (paramPid && paramOrder) {
    experimentState.participantId = paramPid;
    experimentState.orderPattern = paramOrder.toUpperCase();
  } else {
    timeline.push({
      type: jsPsychSurveyHtmlForm,
      preamble: `<div class="instruction-box"><h2>実験者設定（被験者ID・条件順序の指定）</h2></div>`,
      html: `
        <div class="instruction-box">
          <p><label>被験者ID：<br>
            <input name="pid" type="text" value="P01" required style="padding:8px; font-size:16px; width:200px;">
          </label></p>
          <p><label>提示順序パターン（A=UD標準, B=感情一致, C=感情不一致）：<br>
            <select name="order" style="padding:8px; font-size:16px; width:220px;">
              <option value="ABC">ABC（UD → 一致 → 不一致）</option>
              <option value="ACB">ACB（UD → 不一致 → 一致）</option>
              <option value="BAC">BAC（一致 → UD → 不一致）</option>
              <option value="BCA">BCA（一致 → 不一致 → UD）</option>
              <option value="CAB">CAB（不一致 → UD → 一致）</option>
              <option value="CBA">CBA（不一致 → 一致 → UD）</option>
            </select>
          </label></p>
        </div>
      `,
      button_label: "設定を確定して次へ",
      on_finish: (data) => {
        experimentState.participantId = data.response.pid.trim();
        experimentState.orderPattern = data.response.order;
      }
    });
  }

  // ------------------------------------------
  // [2] 同意確認・教示（インストラクション）
  // ------------------------------------------
  timeline.push({
    type: jsPsychHtmlButtonResponse,
    stimulus: `
      <div class="instruction-box">
        <h2>文章読解実験へのご協力のお願い</h2>
        <p>本実験では、画面に表示される短い文章を読んでいただき、その後の確認問題に回答していただきます。</p>
        <ul>
          <li><strong>制限時間はありません。</strong>普段通りの速さで、後の質問に答えられるよう内容を理解しながら読んでください。</li>
          <li>文章の画面で「読み終わりました」ボタンを押すと問題画面に切り替わります（問題画面から文章を見返すことはできません）。</li>
          <li>各セットのテスト終了後、目を休めるために<strong>${CONFIG.BREAK_DURATION_MS / 1000}秒間の休憩画面</strong>が表示されます。時間が経過すると自動的に次の開始画面へ進みます。</li>
          <li>全3セット終了後に、簡単なアンケートにご回答いただきます。</li>
        </ul>
        <p>内容に同意いただける場合は、下のボタンを押して練習試行へ進んでください。</p>
      </div>
    `,
    choices: ["同意して練習を始める"],
    button_html: '<button class="primary-btn">%choice%</button>'
  });

  // 画面サイズキャリブレーション（同意画面の直後などに挿入）
  timeline.push({
    type: jsPsychResize,
    item_width: 85.6,    // クレジットカード・交通系ICカードの横幅(mm)
    item_height: 53.98,  // クレジットカード・交通系ICカードの縦幅(mm)
    starting_size: 350,  // ★追加：初期表示時の長辺（横幅）を350pxに設定
    prompt: `
      <div class="instruction-box" style="margin-bottom:16px;">
        <h2>画面サイズの調整</h2>
        <p>すべての参加者で文字の実際の大きさを統一するため、画面サイズの調整を行います。</p>
        <p>お手元に<strong>クレジットカード、キャッシュカード、または交通系ICカード（Suica等）</strong>をご用意ください。<br>
        下の青い枠の右下角をドラッグし、<strong>画面に当てたカードと全く同じ大きさ</strong>に調整してから「次へ」を押してください。</p>
      </div>
    `,
    button_label: "調整を完了して次へ",
    pixels_per_unit: 4   // 1mmあたり4pxに設定（20pxの文字 ＝ 物理サイズ5.0mmに統一）
  });

  // ------------------------------------------
  // [3] 練習試行（待機 → 短文読解 → 練習問題2問）
  // ------------------------------------------
  const pTask = taskData.practice;
  timeline.push({
    type: jsPsychHtmlButtonResponse,
    stimulus: `
      <div class="instruction-box" style="text-align:center;">
        <h2>【練習試行】</h2>
        <p>まずは操作に慣れるための練習を行います。<br>準備ができたら「読み始める」ボタンを押してください。</p>
      </div>
    `,
    choices: ["読み始める"],
    button_html: '<button class="primary-btn">%choice%</button>'
  });

  timeline.push({
    type: jsPsychHtmlButtonResponse,
    stimulus: `<div class="reading-container">${buildTextHTML(pTask.segments, "Match")}</div>`,
    choices: ["読み終わりました"],
    button_html: '<button class="primary-btn">%choice%</button>'
  });

  pTask.questions.forEach((q, qIdx) => {
    timeline.push({
      type: jsPsychHtmlButtonResponse,
      stimulus: `<div class="question-box"><p><strong>【練習】</strong> ${q.prompt}</p></div>`,
      choices: q.options,
      button_html: '<button class="choice-btn">%choice%</button>'
    });
  });

  timeline.push({
    type: jsPsychHtmlButtonResponse,
    stimulus: `
      <div class="instruction-box" style="text-align:center;">
        <h2>練習は終了です</h2>
        <p>次から本実験（全3セット）が始まります。<br>準備ができたら下のボタンを押してください。</p>
      </div>
    `,
    choices: ["本実験へ進む"],
    button_html: '<button class="primary-btn">%choice%</button>'
  });

  // ------------------------------------------
  // [4] 本実験ループ（全3条件）
  // ------------------------------------------
  for (let trialIdx = 0; trialIdx < 3; trialIdx++) {
    const story = taskData.main_texts[trialIdx];
    const charCount = countChars(story.segments);

    // 一時的な試行データ保持オブジェクト
    let currentTrialRecord = {};

    // (4-a) 開始ボタン式待機画面
    timeline.push({
      type: jsPsychHtmlButtonResponse,
      stimulus: `
        <div class="instruction-box" style="text-align:center;">
          <h2>第 ${trialIdx + 1} セット / 全 3 セット</h2>
          <p>準備ができたら「読み始める」ボタンを押してください。<br>ボタンを押すとすぐに文章が表示されます。</p>
        </div>
      `,
      choices: ["読み始める"],
      button_html: '<button class="primary-btn">%choice%</button>'
    });

    // (4-b) 課題文表示（自己ペース読解 & ミリ秒計測）
    timeline.push({
      type: jsPsychHtmlButtonResponse,
      stimulus: () => {
        const orderChars = experimentState.orderPattern.split("");
        const condCode = orderChars[trialIdx]; // "A", "B", or "C"
        const condition = CONFIG.CONDITION_MAP[condCode];
        return `<div class="reading-container">${buildTextHTML(story.segments, condition)}</div>`;
      },
      choices: ["読み終わりました"],
      button_html: '<button class="primary-btn">%choice%</button>',
      on_finish: (data) => {
        const orderChars = experimentState.orderPattern.split("");
        const condition = CONFIG.CONDITION_MAP[orderChars[trialIdx]];
        const rtMs = Math.round(data.rt);
        const cpm = Math.round(charCount / (rtMs / 60000));

        currentTrialRecord = {
          participant_id: experimentState.participantId,
          order_pattern: experimentState.orderPattern,
          trial_index: trialIdx + 1,
          condition: condition,
          text_id: story.text_id,
          char_count: charCount,
          reading_time_ms: rtMs,
          cpm: cpm,
          score_total: 0,
          score_literal: 0,
          score_inference: 0
        };
      }
    });

    // (4-c) 理解度テスト（1問ずつ提示、戻り不可）
    story.questions.forEach((q, qIdx) => {
      timeline.push({
        type: jsPsychHtmlButtonResponse,
        stimulus: `
          <div class="question-box">
            <p style="font-size:14px; color:#666;">第 ${trialIdx + 1} セット 確認問題（${qIdx + 1} / ${story.questions.length}）</p>
            <p>${q.prompt}</p>
          </div>
        `,
        choices: q.options,
        button_html: '<button class="choice-btn">%choice%</button>',
        on_finish: (data) => {
          const isCorrect = data.response === q.correct_index ? 1 : 0;
          currentTrialRecord.score_total += isCorrect;
          if (q.type === "literal") {
            currentTrialRecord.score_literal += isCorrect;
          } else if (q.type === "inference") {
            currentTrialRecord.score_inference += isCorrect;
          }

          // 最終問題回答時にログ配列へ確定追加
          if (qIdx === story.questions.length - 1) {
            experimentState.trialLogs.push(currentTrialRecord);
          }
        }
      });
    });

    // (4-d) 休憩画面（1・2セット目の後のみ挿入）
    if (trialIdx < 2) {
      timeline.push({
        type: jsPsychHtmlButtonResponse,
        stimulus: `
          <div class="instruction-box" style="text-align:center; padding: 48px 40px;">
            <h2 style="border:none; font-size:1.5rem; margin-bottom:16px;">休憩時間中</h2>
            <p style="color:#555555;">目を休めてそのままお待ちください。<br>時間が経過すると自動的に次の開始画面へ進みます。</p>
          </div>
        `,
        choices: [],
        trial_duration: CONFIG.BREAK_DURATION_MS
      });
    }
  }

  // ------------------------------------------
  // [5] 事後一括アンケート画面（サンプル見本付き）
  // ------------------------------------------
  const sampleSegments = [
    { text: "駅のホームで時計を見上げた。", emotion: "neutral" },
    { text: "胸の奥に熱い感情がこみ上げる。", emotion: "anger" },
    { text: "やがて穏やかな笑顔がこぼれた。", emotion: "joy" }
  ];

  timeline.push({
    type: jsPsychSurveyHtmlForm,
    preamble: `
      <div class="survey-container" style="margin-bottom:0; padding-bottom:0;">
        <h2>事後アンケート</h2>
        <p>実験でお読みいただいた3種類の書体スタイルについてお伺いします。下の見本を参考に、それぞれの印象を評価してください。</p>
        <div class="sample-cards">
          <div class="sample-card">
            <h4>タイプ1（標準・均一書体）</h4>
            <div style="font-size:16px;">${buildTextHTML(sampleSegments, "UD")}</div>
          </div>
          <div class="sample-card">
            <h4>タイプ2（感情一致書体）</h4>
            <div style="font-size:16px;">${buildTextHTML(sampleSegments, "Match")}</div>
          </div>
          <div class="sample-card">
            <h4>タイプ3（感情不一致書体）</h4>
            <div style="font-size:16px;">${buildTextHTML(sampleSegments, "Mismatch")}</div>
          </div>
        </div>
      </div>
    `,
    html: `
      <div class="survey-container" style="padding-top:0;">
        <p><strong>1. 各タイプの評価（1：まったくそう思わない 〜 5：非常にそう思う）</strong></p>
        <table class="survey-table">
          <thead>
            <tr>
              <th>評価項目</th>
              <th>タイプ1（標準）</th>
              <th>タイプ2（一致）</th>
              <th>タイプ3（不一致）</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="text-align:left;">文字が読みやすかった</td>
              <td>${buildRadioGroup("readability_UD")}</td>
              <td>${buildRadioGroup("readability_Match")}</td>
              <td>${buildRadioGroup("readability_Mismatch")}</td>
            </tr>
            <tr>
              <td style="text-align:left;">文章の内容・心情が頭に入りやすかった</td>
              <td>${buildRadioGroup("comprehension_UD")}</td>
              <td>${buildRadioGroup("comprehension_Match")}</td>
              <td>${buildRadioGroup("comprehension_Mismatch")}</td>
            </tr>
            <tr>
              <td style="text-align:left;">読んでいて目が疲れにくかった</td>
              <td>${buildRadioGroup("fatigue_UD")}</td>
              <td>${buildRadioGroup("fatigue_Match")}</td>
              <td>${buildRadioGroup("fatigue_Mismatch")}</td>
            </tr>
          </tbody>
        </table>

        <p><strong>2. 「最も内容が理解しやすかった順」に順位をつけてください（1位〜3位）</strong></p>
        <p>
          タイプ1（標準）：
          <select name="rank_UD" required><option value="">選択</option><option value="1">1位</option><option value="2">2位</option><option value="3">3位</option></select>
           タイプ2（一致）：
          <select name="rank_Match" required><option value="">選択</option><option value="1">1位</option><option value="2">2位</option><option value="3">3位</option></select>
           タイプ3（不一致）：
          <select name="rank_Mismatch" required><option value="">選択</option><option value="1">1位</option><option value="2">2位</option><option value="3">3位</option></select>
        </p>

        <p><strong>3. 自由記述（書体の変化に気づいたか、読み心地の感想など）</strong></p>
        <textarea name="free_comment" rows="4" style="width:100%; padding:8px; font-size:15px;" placeholder="自由にご記入ください"></textarea>
      </div>
    `,
    button_label: "回答を送信して実験を終了する",
    on_finish: (data) => {
      experimentState.surveyResult = data.response;
    }
  });

  // ------------------------------------------
  // [6] 実験終了・CSV自動出力画面
  // ------------------------------------------
  timeline.push({
    type: jsPsychHtmlButtonResponse,
    stimulus: `
      <div class="instruction-box" style="text-align:center;">
        <h2>実験はすべて終了です</h2>
        <p>ご協力ありがとうございました。結果データ（CSV）が自動的にダウンロードされます。</p>
        <p style="font-size:14px; color:#666;">※自動ダウンロードが始まらない場合は、下のボタンを押してください。</p>
      </div>
    `,
    choices: ["結果CSVを再ダウンロードする"],
    button_html: '<button class="primary-btn">%choice%</button>',
    on_load: () => {
      downloadCSV();
    },
    on_finish: () => {
      downloadCSV();
    }
  });

  jsPsych.run(timeline);
}

// 1〜5段階ラジオボタン生成ヘルパー
function buildRadioGroup(name) {
  return [1, 2, 3, 4, 5].map(val =>
    `<label style="margin:0 4px;"><input type="radio" name="${name}" value="${val}" required>${val}</label>`
  ).join("");
}

// 実行開始
window.addEventListener("DOMContentLoaded", initExperiment);