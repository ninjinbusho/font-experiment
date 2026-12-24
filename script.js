// ==========================================
// 実験パラメータ設定（必要に応じて変更）
// ==========================================
const CONFIG = {
  // 休憩画面の秒数（テスト用に10秒に設定。本番では 60000 (=60秒) 等に変更してください）
  BREAK_DURATION_MS: 10000,
  // GAS ウェブアプリのURL（/exec で終わるURL）を貼り付け
  GAS_ENDPOINT_URL: "https://script.google.com/macros/s/AKfycbxXeabxRwCSv8khPPSZi5zjNDIHy4wCSPOp9dcuyb6K3O5aa6CATBlC1usgkONfA5lL/exec",
  // デモモード時もスプレッドシートへ送信するか（通常は false 推奨）
  SEND_DEMO_DATA: false,
  // フォントごとの感情設定で提示する中立的な例文
  FONT_MAP_SAMPLE_TEXT: "テーブルの上に白いノートと、青いペンが置かれています。",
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

// プルチック8感情の定義
const EMOTIONS = [
  { key: "joy", label: "喜び" },
  { key: "trust", label: "信頼" },
  { key: "fear", label: "恐れ" },
  { key: "surprise", label: "驚き" },
  { key: "sadness", label: "悲しみ" },
  { key: "disgust", label: "嫌悪" },
  { key: "anger", label: "怒り" },
  { key: "anticipation", label: "期待" }
];

// 感情割り当て対象の8フォント（BIZ UDGothic は neutral / UD 基準として固定）
const FONT_CANDIDATES = [
  { key: "zen_maru_gothic", name: "Zen Maru Gothic", cssClass: "emo-joy", defaultEmotion: "joy" },
  { key: "shippori_mincho", name: "しっぽり明朝", cssClass: "emo-trust", defaultEmotion: "trust" },
  { key: "kaisei_decol", name: "解星デコール", cssClass: "emo-fear", defaultEmotion: "fear" },
  { key: "dela_gothic_one", name: "デラゴシック One", cssClass: "emo-surprise", defaultEmotion: "surprise" },
  { key: "sawarabi_mincho", name: "さわらび明朝", cssClass: "emo-sadness", defaultEmotion: "sadness" },
  { key: "rocknroll_one", name: "RocknRoll One", cssClass: "emo-disgust", defaultEmotion: "disgust" },
  { key: "reggae_one", name: "レゲエ One", cssClass: "emo-anger", defaultEmotion: "anger" },
  { key: "yusei_magic", name: "Yusei Magic", cssClass: "emo-anticipation", defaultEmotion: "anticipation" }
];

// 初期（デフォルト）の感情 -> CSSクラス対応表
const DEFAULT_FONT_CLASS_MAP = {
  neutral: "emo-neutral",
  joy: "emo-joy",
  trust: "emo-trust",
  fear: "emo-fear",
  surprise: "emo-surprise",
  sadness: "emo-sadness",
  disgust: "emo-disgust",
  anger: "emo-anger",
  anticipation: "emo-anticipation"
};

// CSV出力用ヘッダー定義（GAS側の列順と対応）
const QUESTION_HEADERS = [
  "participant_id",
  "order_pattern",
  "trial_index",
  "condition",
  "text_id",
  "char_count",
  "reading_time_ms",
  "cpm",
  "q_index",
  "q_id",
  "q_type",
  "selected_index",
  "selected_text",
  "correct_index",
  "is_correct",
  "question_rt_ms"
];

const FONT_MAPPING_HEADERS = [
  "participant_id",
  "order_pattern",
  "display_order",
  "font_key",
  "font_name",
  "css_class",
  "assigned_emotion",
  "is_custom"
];

const SURVEY_HEADERS = [
  "participant_id",
  "order_pattern",
  "age",
  "gender",
  "native_language",
  "vision_pc_ok",
  "reading_frequency",
  "media_paper",
  "media_pc",
  "media_mobile",
  "design_experience",
  "condA_readability",
  "condA_comprehension",
  "condA_fatigue",
  "condB_readability",
  "condB_comprehension",
  "condB_fatigue",
  "condC_readability",
  "condC_comprehension",
  "condC_fatigue",
  "rank_condA",
  "rank_condB",
  "rank_condC",
  "preferred_future_font",
  "noticed_font_change",
  "free_comment"
];

// URLパラメータの取得（例: ?pid=P01&order=BCA&demo=1）
const urlParams = new URLSearchParams(window.location.search);
const paramPid = urlParams.get("pid");
const paramOrder = urlParams.get("order");
const paramDemo = urlParams.get("demo");

// グローバル変数（被験者情報・デモ状態・フォント設定・計測ログ保持用）
let experimentState = {
  participantId: paramPid || "P01",
  orderPattern: paramOrder ? paramOrder.toUpperCase() : "ABC",
  demoMode: paramDemo === "1" || paramDemo === "true",
  fontClassMap: { ...DEFAULT_FONT_CLASS_MAP },
  fontMappingLogs: [],
  questionLogs: [],
  surveyResult: null
};

// jsPsychインスタンス参照（固定UIボタンからの操作用）
let jsPsychInstance = null;

// ==========================================
// 固定UI（デモ用スキップ・実験中止ボタン・確認モーダル）
// ==========================================
function setupControlUI() {
  if (document.getElementById("experiment-control-bar")) return;

  const bar = document.createElement("div");
  bar.id = "experiment-control-bar";
  bar.className = "control-bar";
  bar.style.display = "none";
  bar.innerHTML = `
    <button type="button" id="demo-skip-btn" class="ctrl-btn ctrl-skip-btn" style="display:none;">デモ用：スキップ</button>
    <button type="button" id="abort-exp-btn" class="ctrl-btn ctrl-abort-btn" style="display:none;">実験を中止する</button>
  `;
  document.body.appendChild(bar);

  const modal = document.createElement("div");
  modal.id = "abort-modal";
  modal.className = "modal-overlay";
  modal.style.display = "none";
  modal.innerHTML = `
    <div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="abort-modal-title">
      <h3 id="abort-modal-title">実験を中止しますか？</h3>
      <p>途中で中止した場合、これまでの回答データは保存されずに破棄されます。<br>中止することによって不利益が生じることは一切ありません。</p>
      <div class="modal-actions">
        <button type="button" id="abort-cancel-btn" class="primary-btn" style="padding:12px 24px; font-size:15px;">実験を続ける</button>
        <button type="button" id="abort-confirm-btn" class="danger-btn">中止して終了する</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  // デモ用スキップボタン押下
  document.getElementById("demo-skip-btn").addEventListener("click", () => {
    if (!jsPsychInstance) return;
    jsPsychInstance.pluginAPI.clearAllTimeouts();
    jsPsychInstance.finishTrial({ skipped: true });
  });

  // 実験中止ボタン押下（確認モーダルを開く）
  document.getElementById("abort-exp-btn").addEventListener("click", () => {
    modal.style.display = "flex";
  });

  // モーダル：キャンセル（実験を続ける）
  document.getElementById("abort-cancel-btn").addEventListener("click", () => {
    modal.style.display = "none";
  });

  // モーダル：中止確定（データを破棄して終了）
  document.getElementById("abort-confirm-btn").addEventListener("click", () => {
    modal.style.display = "none";
    updateControlBar({ showSkip: false, showAbort: false });

    // メモリ上の計測・設定データを破棄
    experimentState.fontClassMap = { ...DEFAULT_FONT_CLASS_MAP };
    experimentState.fontMappingLogs = [];
    experimentState.questionLogs = [];
    experimentState.surveyResult = null;

    if (jsPsychInstance) {
      jsPsychInstance.pluginAPI.clearAllTimeouts();

      // キャリブレーションで適用された拡大率をリセットして終了画面を表示
      const wrapper = document.querySelector(".jspsych-content-wrapper");
      if (wrapper) {
        wrapper.style.transform = "none";
      }

      jsPsychInstance.endExperiment(`
        <div class="instruction-box" style="text-align:center; margin-top:40px;">
          <h2>実験を中止しました</h2>
          <p>ご参加ありがとうございました。ここまでの回答データは保存されず、すべて破棄されました。</p>
          <p style="font-size:14px; color:#666;">このブラウザタブ（ウィンドウ）を閉じて終了してください。</p>
        </div>
      `);
    }
  });
}

function updateControlBar({ showSkip, showAbort }) {
  const bar = document.getElementById("experiment-control-bar");
  const skipBtn = document.getElementById("demo-skip-btn");
  const abortBtn = document.getElementById("abort-exp-btn");
  if (!bar || !skipBtn || !abortBtn) return;

  skipBtn.style.display = showSkip ? "inline-block" : "none";
  abortBtn.style.display = showAbort ? "inline-block" : "none";
  bar.style.display = (showSkip || showAbort) ? "flex" : "none";
}

// ==========================================
// ヘルパー関数
// ==========================================
function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// 被験者が設定した fontClassMap を参照して課題文HTMLを生成
function buildTextHTML(segments, condition) {
  return segments.map((seg) => {
    let emoClass = "emo-neutral";
    if (condition === "Match") {
      emoClass = experimentState.fontClassMap[seg.emotion] || "emo-neutral";
    } else if (condition === "Mismatch") {
      const shifted = CONFIG.MISMATCH_SHIFT[seg.emotion] || "neutral";
      emoClass = experimentState.fontClassMap[shifted] || "emo-neutral";
    }
    return `<span class="${emoClass}">${seg.text}</span>`;
  }).join("");
}

function countChars(segments) {
  return segments.reduce((sum, seg) => sum + seg.text.length, 0);
}

// 7段階評価テーブルのヘッダー・行生成ヘルパー
function buildLikert7Header(minLabel = "まったく<br>そう思わない", maxLabel = "非常に<br>そう思う") {
  return `
    <tr>
      <th style="text-align:left; padding:8px 10px;">質問項目</th>
      <th>1<span class="scale-end">${minLabel}</span></th>
      <th>2</th>
      <th>3</th>
      <th>4<span class="scale-end">どちらとも<br>いえない</span></th>
      <th>5</th>
      <th>6</th>
      <th>7<span class="scale-end">${maxLabel}</span></th>
    </tr>
  `;
}

function buildLikert7Row(name, labelText) {
  const cells = [1, 2, 3, 4, 5, 6, 7].map((val) =>
    `<td><label class="likert-cell"><input type="radio" name="${name}" value="${val}" required></label></td>`
  ).join("");
  return `
    <tr>
      <td class="likert-label">${labelText}</td>
      ${cells}
    </tr>
  `;
}

// ==========================================
// データ整形・CSV生成・GAS送信関数
// ==========================================
function buildSurveyRecord() {
  const s = experimentState.surveyResult;
  const hasSurvey = s && typeof s === "object";

  return {
    participant_id: experimentState.participantId,
    order_pattern: experimentState.orderPattern,
    age: hasSurvey ? (s.age ?? "") : "",
    gender: hasSurvey ? (s.gender ?? "") : "",
    native_language: hasSurvey ? (s.native_language ?? "") : "",
    vision_pc_ok: hasSurvey ? (s.vision_pc_ok ?? "") : "",
    reading_frequency: hasSurvey ? (s.reading_frequency ?? "") : "",
    media_paper: hasSurvey ? (s.media_paper ? 1 : 0) : "",
    media_pc: hasSurvey ? (s.media_pc ? 1 : 0) : "",
    media_mobile: hasSurvey ? (s.media_mobile ? 1 : 0) : "",
    design_experience: hasSurvey ? (s.design_experience ?? "") : "",
    condA_readability: hasSurvey ? (s.condA_readability ?? "") : "",
    condA_comprehension: hasSurvey ? (s.condA_comprehension ?? "") : "",
    condA_fatigue: hasSurvey ? (s.condA_fatigue ?? "") : "",
    condB_readability: hasSurvey ? (s.condB_readability ?? "") : "",
    condB_comprehension: hasSurvey ? (s.condB_comprehension ?? "") : "",
    condB_fatigue: hasSurvey ? (s.condB_fatigue ?? "") : "",
    condC_readability: hasSurvey ? (s.condC_readability ?? "") : "",
    condC_comprehension: hasSurvey ? (s.condC_comprehension ?? "") : "",
    condC_fatigue: hasSurvey ? (s.condC_fatigue ?? "") : "",
    rank_condA: hasSurvey ? (s.rank_condA ?? "") : "",
    rank_condB: hasSurvey ? (s.rank_condB ?? "") : "",
    rank_condC: hasSurvey ? (s.rank_condC ?? "") : "",
    preferred_future_font: hasSurvey ? (s.preferred_future_font ?? "") : "",
    noticed_font_change: hasSurvey ? (s.noticed_font_change ?? "") : "",
    free_comment: hasSurvey && s.free_comment
      ? String(s.free_comment).replace(/\r?\n/g, " ")
      : ""
  };
}

function buildCSVContent(headers, records) {
  const escapeCSV = (val) => {
    const str = String(val ?? "");
    return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const rows = records.map((rec) =>
    headers.map((h) => escapeCSV(rec[h])).join(",")
  );
  // Excelで文字化けしないようBOM付きUTF-8で出力
  return "\uFEFF" + [headers.join(","), ...rows].join("\n");
}

function buildSubmissionPayload(timestamp) {
  const safePid = (experimentState.participantId || "test").replace(/[\\/:*?"<>|\s]/g, "_");
  const questionRecords = experimentState.questionLogs;
  const fontMappingRecords = experimentState.fontMappingLogs;
  const surveyRecord = buildSurveyRecord();

  return {
    is_demo: experimentState.demoMode,
    questions_filename: `questions_${safePid}_${timestamp}.csv`,
    questions_csv: buildCSVContent(QUESTION_HEADERS, questionRecords),
    question_rows: questionRecords,
    font_mapping_filename: `font_mapping_${safePid}_${timestamp}.csv`,
    font_mapping_csv: buildCSVContent(FONT_MAPPING_HEADERS, fontMappingRecords),
    font_mapping_rows: fontMappingRecords,
    survey_filename: `survey_${safePid}_${timestamp}.csv`,
    survey_csv: buildCSVContent(SURVEY_HEADERS, [surveyRecord]),
    survey_row: surveyRecord
  };
}

function downloadCSV(filename, csvContent) {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function sendResultsToGAS(payload) {
  if (!CONFIG.GAS_ENDPOINT_URL || CONFIG.GAS_ENDPOINT_URL.includes("あなたのID")) {
    throw new Error("GAS_ENDPOINT_URL が設定されていません");
  }

  const res = await fetch(CONFIG.GAS_ENDPOINT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new Error(`HTTPエラー: ${res.status}`);
  }

  const json = await res.json();
  if (json.status !== "ok") {
    throw new Error(json.message || "サーバー側で保存に失敗しました");
  }
  return json;
}

// ==========================================
// メイン処理：JSON読み込みとjsPsychタイムライン構築
// ==========================================
async function initExperiment() {
  setupControlUI();

  // Webフォントの読み込み完了を待機（描画ラグ防止）
  await document.fonts.ready;

  // tasks.json の読み込み
  const response = await fetch("tasks.json");
  const taskData = await response.json();

  jsPsychInstance = initJsPsych({
    display_element: "jspsych-target"
  });

  const timeline = [];

  // ------------------------------------------
  // [1] 実験設定・ID入力画面（URLパラメータがない場合）
  // ------------------------------------------
  if (!paramPid || !paramOrder) {
    timeline.push({
      type: jsPsychSurveyHtmlForm,
      on_start: () => {
        updateControlBar({ showSkip: experimentState.demoMode, showAbort: false });
      },
      preamble: `<div class="instruction-box"><h2>実験者設定（被験者ID・条件順序の指定）</h2></div>`,
      html: `
        <div class="instruction-box">
          <p><label>被験者ID：<br>
            <input name="pid" type="text" value="${experimentState.participantId}" required style="padding:8px; font-size:16px; width:200px;">
          </label></p>
          <p><label>提示順序パターン（A=UD標準, B=感情一致, C=感情不一致）：<br>
            <select name="order" style="padding:8px; font-size:16px; width:270px;">
              <option value="ABC">ABC（UD → 一致 → 不一致）</option>
              <option value="ACB">ACB（UD → 不一致 → 一致）</option>
              <option value="BAC">BAC（一致 → UD → 不一致）</option>
              <option value="BCA">BCA（一致 → 不一致 → UD）</option>
              <option value="CAB">CAB（不一致 → UD → 一致）</option>
              <option value="CBA">CBA（不一致 → 一致 → UD）</option>
              <option value="AAA">AAA（テスト用：すべてUD標準）</option>
            </select>
          </label></p>
          <p style="margin-top:20px; padding-top:14px; border-top:1px solid #e2e8f0;">
            <label style="cursor:pointer;">
              <input name="demo" type="checkbox" value="1" ${experimentState.demoMode ? "checked" : ""}>
              <strong>デモモードを有効にする（スキップボタンを表示）</strong>
            </label>
          </p>
        </div>
      `,
      button_label: "設定を確定して次へ",
      on_finish: (data) => {
        if (!data.skipped && data.response) {
          experimentState.participantId = data.response.pid.trim();
          experimentState.orderPattern = data.response.order;
          experimentState.demoMode = Boolean(data.response.demo);
        }
      }
    });
  }

  // ------------------------------------------
  // [2] 実験手順の説明（教示）
  // ------------------------------------------
  timeline.push({
    type: jsPsychHtmlButtonResponse,
    on_start: () => {
      updateControlBar({ showSkip: experimentState.demoMode, showAbort: true });
    },
    stimulus: `
      <div class="instruction-box">
        <h2>実験手順の説明</h2>
        <p>これから、画面に表示される短い文章を読んでいただき、その後の確認問題に回答していただきます。</p>
        <ul>
          <li>最初に画面サイズの調整を行い、続けて<strong>8種類の書体がどの感情に近いか</strong>を設定していただきます。</li>
          <li><strong>文章読解には制限時間はありません。</strong>普段通りの速さで、後の質問に答えられるよう内容を理解しながら読んでください。</li>
          <li>文章の画面で「読み終わりました」ボタンを押すと問題画面に切り替わります（問題画面から文章を見返すことはできません）。</li>
          <li>各セットのテスト終了後、目を休めるために<strong>${CONFIG.BREAK_DURATION_MS / 1000}秒間の休憩画面</strong>が表示されます。時間が経過すると自動的に次の開始画面へ進みます。</li>
          <li>全3セット終了後に、アンケートにご回答いただきます。</li>
          <li>実験中に中止したい場合は、いつでも画面右上の「実験を中止する」ボタンから終了できます（途中データは破棄されます）。</li>
        </ul>
        <p>準備ができたら、下のボタンを押して画面サイズの調整へ進んでください。</p>
      </div>
    `,
    choices: ["次へ（画面サイズの調整）"],
    button_html: '<button class="primary-btn">%choice%</button>'
  });

  // ------------------------------------------
  // [3] 画面サイズキャリブレーション（クレジットカード法）
  // ------------------------------------------
  timeline.push({
    type: jsPsychResize,
    item_width: 85.6,    // クレジットカード・交通系ICカードの横幅(mm)
    item_height: 53.98,  // クレジットカード・交通系ICカードの縦幅(mm)
    starting_size: 350,  // 初期表示時の長辺（横幅）を350pxに設定
    prompt: `
      <div class="instruction-box" style="margin-bottom:16px;">
        <h2>画面サイズの調整</h2>
        <p>すべての参加者で文字の実際の大きさを統一するため、画面サイズの調整を行います。</p>
        <p>お手元に<strong>クレジットカード、キャッシュカード、または交通系ICカード（Suica等）</strong>をご用意ください。<br>
        下の青い枠の右下角をドラッグし、<strong>画面に当てたカードと全く同じ大きさ</strong>に調整してから「次へ」を押してください。</p>
      </div>
    `,
    button_label: "調整を完了してフォント設定へ進む",
    pixels_per_unit: 4   // 1mmあたり4pxに設定（20pxの文字 ＝ 物理サイズ5.0mmに統一）
  });

  // ------------------------------------------
  // [4] フォントごとの感情設定フェーズ（ランダム順・重複なし）
  // ------------------------------------------
  const shuffledFonts = shuffleArray(FONT_CANDIDATES);
  const emotionOptionsHTML = [
    `<option value="">感情を選択…</option>`,
    ...EMOTIONS.map((e) => `<option value="${e.key}">${e.label}</option>`)
  ].join("");

  timeline.push({
    type: jsPsychSurveyHtmlForm,
    preamble: `
      <div class="instruction-box" style="margin-bottom:16px;">
        <h2>書体と感情の設定</h2>
        <p>下の8種類の書体で表示された文章を見て、<strong>それぞれ最も印象が近い感情</strong>をプルダウンから1つずつ選んでください。</p>
        <p style="font-size:14px; color:#475569; margin-bottom:0;">
          ※「正解」はありません。あなたの直感で、8つの感情（喜び・信頼・恐れ・驚き・悲しみ・嫌悪・怒り・期待）が<strong>重複しないように1つずつ</strong>割り当ててください。
        </p>
      </div>
    `,
    html: `
      <div class="font-map-status">
        <div class="font-map-status-header">
          <p id="font-map-status-msg" class="font-map-status-msg"></p>
          <button type="button" id="font-map-reset-btn" class="ctrl-btn ctrl-abort-btn">選択をすべてリセット</button>
        </div>
        <div id="font-map-chips" class="font-map-chips"></div>
      </div>
      <div class="font-map-list">
        ${shuffledFonts.map((font, idx) => `
          <div class="font-map-row">
            <div class="font-map-sample-wrap">
              <span class="font-map-label">フォント ${idx + 1}</span>
              <div class="font-map-sample">
                <span class="${font.cssClass}">${CONFIG.FONT_MAP_SAMPLE_TEXT}</span>
              </div>
            </div>
            <select name="map_${font.key}" class="font-map-select" required>
              ${emotionOptionsHTML}
            </select>
          </div>
        `).join("")}
      </div>
    `,
    button_label: "設定を完了して練習を始める",
    on_load: () => {
      const selects = Array.from(document.querySelectorAll(".font-map-select"));
      const submitBtn = document.getElementById("jspsych-survey-html-form-next");
      const statusMsg = document.getElementById("font-map-status-msg");
      const chipContainer = document.getElementById("font-map-chips");
      const resetBtn = document.getElementById("font-map-reset-btn");

      const validateFontMapping = () => {
        const counts = {};
        EMOTIONS.forEach((e) => { counts[e.key] = 0; });

        selects.forEach((sel) => {
          if (sel.value) {
            counts[sel.value] = (counts[sel.value] || 0) + 1;
          }
        });

        let hasDuplicate = false;
        let missingCount = 0;

        selects.forEach((sel) => {
          const row = sel.closest(".font-map-row");
          const val = sel.value;
          if (val && counts[val] > 1) {
            hasDuplicate = true;
            if (row) row.classList.add("has-error");
          } else {
            if (row) row.classList.remove("has-error");
          }
          if (!val) missingCount++;
        });

        if (chipContainer) {
          chipContainer.innerHTML = EMOTIONS.map((e) => {
            const c = counts[e.key];
            let cls = "emo-chip";
            let badge = "";
            if (c === 1) {
              cls += " done";
              badge = " ✓";
            } else if (c > 1) {
              cls += " dup";
              badge = ` ×${c}`;
            }
            return `<span class="${cls}">${e.label}${badge}</span>`;
          }).join("");
        }

        const isValid = !hasDuplicate && missingCount === 0;
        if (submitBtn) {
          submitBtn.disabled = !isValid;
        }

        if (statusMsg) {
          if (hasDuplicate) {
            statusMsg.style.color = "#b91c1c";
            statusMsg.textContent = "同じ感情が複数のフォントに選ばれています。重複しないように調整してください。";
          } else if (missingCount > 0) {
            statusMsg.style.color = "#475569";
            statusMsg.textContent = `あと ${missingCount} つのフォントに感情を選んでください。`;
          } else {
            statusMsg.style.color = "#15803d";
            statusMsg.textContent = "すべての割り当てが完了しました。下のボタンから練習へ進んでください。";
          }
        }
      };

      selects.forEach((sel) => sel.addEventListener("change", validateFontMapping));
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          selects.forEach((sel) => { sel.value = ""; });
          validateFontMapping();
        });
      }
      validateFontMapping();
    },
    on_finish: (data) => {
      if (data.skipped || !data.response) {
        experimentState.fontClassMap = { ...DEFAULT_FONT_CLASS_MAP };
        experimentState.fontMappingLogs = shuffledFonts.map((font, idx) => ({
          participant_id: experimentState.participantId,
          order_pattern: experimentState.orderPattern,
          display_order: idx + 1,
          font_key: font.key,
          font_name: font.name,
          css_class: font.cssClass,
          assigned_emotion: font.defaultEmotion,
          is_custom: 0
        }));
        return;
      }

      const newMap = { neutral: "emo-neutral" };
      const newLogs = [];

      shuffledFonts.forEach((font, idx) => {
        const assignedEmo = data.response[`map_${font.key}`] || "";
        if (assignedEmo) {
          newMap[assignedEmo] = font.cssClass;
        }
        newLogs.push({
          participant_id: experimentState.participantId,
          order_pattern: experimentState.orderPattern,
          display_order: idx + 1,
          font_key: font.key,
          font_name: font.name,
          css_class: font.cssClass,
          assigned_emotion: assignedEmo,
          is_custom: 1
        });
      });

      experimentState.fontClassMap = newMap;
      experimentState.fontMappingLogs = newLogs;
    }
  });

  // ------------------------------------------
  // [5] 練習試行（待機 → 短文読解 → 練習問題2問）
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
    stimulus: () => `<div class="reading-container">${buildTextHTML(pTask.segments, "Match")}</div>`,
    choices: ["読み終わりました"],
    button_html: '<button class="primary-btn">%choice%</button>'
  });

  pTask.questions.forEach((q) => {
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
  // [6] 本実験ループ（全3条件）
  // ------------------------------------------
  for (let trialIdx = 0; trialIdx < 3; trialIdx++) {
    const story = taskData.main_texts[trialIdx];
    const charCount = countChars(story.segments);

    let currentReadingMeta = {};

    // (6-a) 開始ボタン式待機画面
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

    // (6-b) 課題文表示（自己ペース読解 & ミリ秒計測）
    timeline.push({
      type: jsPsychHtmlButtonResponse,
      stimulus: () => {
        const orderChars = experimentState.orderPattern.split("");
        const condCode = orderChars[trialIdx];
        const condition = CONFIG.CONDITION_MAP[condCode] || "UD";
        return `<div class="reading-container">${buildTextHTML(story.segments, condition)}</div>`;
      },
      choices: ["読み終わりました"],
      button_html: '<button class="primary-btn">%choice%</button>',
      on_finish: (data) => {
        const orderChars = experimentState.orderPattern.split("");
        const condition = CONFIG.CONDITION_MAP[orderChars[trialIdx]] || "UD";
        const isSkipped = Boolean(data.skipped);
        const rtMs = (!isSkipped && typeof data.rt === "number" && Number.isFinite(data.rt))
          ? Math.round(data.rt)
          : "";
        const cpm = (typeof rtMs === "number" && rtMs > 0)
          ? Math.round(charCount / (rtMs / 60000))
          : "";

        currentReadingMeta = {
          condition: condition,
          reading_time_ms: rtMs,
          cpm: cpm
        };
      }
    });

    // (6-c) 理解度テスト（1問＝1行でそのまま生データを記録）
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
          const isSkipped = Boolean(data.skipped);
          const hasSelection = !isSkipped && typeof data.response === "number";
          const selectedIndex = hasSelection ? data.response : "";
          const selectedText = hasSelection ? (q.options[data.response] ?? "") : "";
          const isCorrect = hasSelection ? (data.response === q.correct_index ? 1 : 0) : "";
          const questionRtMs = (!isSkipped && typeof data.rt === "number" && Number.isFinite(data.rt))
            ? Math.round(data.rt)
            : "";

          experimentState.questionLogs.push({
            participant_id: experimentState.participantId,
            order_pattern: experimentState.orderPattern,
            trial_index: trialIdx + 1,
            condition: currentReadingMeta.condition ?? "",
            text_id: story.text_id,
            char_count: charCount,
            reading_time_ms: currentReadingMeta.reading_time_ms ?? "",
            cpm: currentReadingMeta.cpm ?? "",
            q_index: qIdx + 1,
            q_id: q.q_id,
            q_type: q.type,
            selected_index: selectedIndex,
            selected_text: selectedText,
            correct_index: q.correct_index,
            is_correct: isCorrect,
            question_rt_ms: questionRtMs
          });
        }
      });
    });

    // (6-d) 休憩画面（1・2セット目の後のみ挿入）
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
  // [7] 事後一括アンケート画面（新仕様・7段階評価）
  // ------------------------------------------
  const sampleSegments = [
    { text: "駅のホームで時計を見上げた。", emotion: "neutral" },
    { text: "胸の奥に熱い感情がこみ上げる。", emotion: "anger" },
    { text: "やがて穏やかな笑顔がこぼれた。", emotion: "joy" }
  ];

  timeline.push({
    type: jsPsychSurveyHtmlForm,
    preamble: `
      <div class="survey-container" style="margin-bottom:0; padding-bottom:12px;">
        <h2>事後アンケート</h2>
        <div class="scale-legend">
          <strong>【評価尺度について】</strong><br>
          以下の7段階評価の設問では、次の基準でお答えください。
          <ul>
            <li>7：非常にそう思う</li>
            <li>6：かなりそう思う</li>
            <li>5：ややそう思う</li>
            <li>4：どちらともいえない</li>
            <li>3：あまりそう思わない</li>
            <li>2：ほとんどそう思わない</li>
            <li>1：まったくそう思わない</li>
          </ul>
        </div>
      </div>
    `,
    html: () => `
      <div class="survey-container" style="padding-top:0;">
        <!-- 基本情報 -->
        <div class="survey-section" style="border-top:none; margin-top:0; padding-top:4px;">
          <h3>【基本情報】</h3>

          <div class="form-item">
            <p class="form-item-title">Q1. あなたの年齢を教えてください。</p>
            <input type="number" name="age" min="1" max="120" required class="form-text-input" style="width:120px;"> 歳
          </div>

          <div class="form-item">
            <p class="form-item-title">Q2. あなたの性別を教えてください。</p>
            <div class="form-inline-options">
              <label><input type="radio" name="gender" value="男性" required>男性</label>
              <label><input type="radio" name="gender" value="女性" required>女性</label>
              <label><input type="radio" name="gender" value="その他" required>その他</label>
              <label><input type="radio" name="gender" value="回答しない" required>回答しない</label>
            </div>
          </div>

          <div class="form-item">
            <p class="form-item-title">Q3. あなたの母語を教えてください。</p>
            <input type="text" name="native_language" placeholder="例：日本語" required class="form-text-input" style="width:240px;">
          </div>

          <div class="form-item">
            <p class="form-item-title">Q4. 裸眼または矯正（眼鏡・コンタクトレンズ）で日常的なPC画面の読書に支障はありませんか。</p>
            <div class="form-inline-options">
              <label><input type="radio" name="vision_pc_ok" value="はい（支障はない）" required>はい（支障はない）</label>
              <label><input type="radio" name="vision_pc_ok" value="いいえ（支障がある）" required>いいえ（支障がある）</label>
            </div>
          </div>

          <div class="form-item">
            <p class="form-item-title">Q5. 普段、小説や記事などの文章をどの程度読みますか？</p>
            <div class="form-inline-options" style="flex-direction:column; gap:6px;">
              <label><input type="radio" name="reading_frequency" value="ほとんど読まない" required>(ア) ほとんど読まない。</label>
              <label><input type="radio" name="reading_frequency" value="一カ月に一回以上" required>(イ) 一カ月に一回以上</label>
              <label><input type="radio" name="reading_frequency" value="一週間に一回以上" required>(ウ) 一週間に一回以上</label>
              <label><input type="radio" name="reading_frequency" value="毎日読む" required>(エ) 毎日読む</label>
            </div>
          </div>

          <div class="form-item">
            <p class="form-item-title">Q6. 主にどの媒体で読みますか？（複数選択可）</p>
            <div class="form-inline-options" style="flex-direction:column; gap:6px;">
              <label><input type="checkbox" name="media_paper" value="1">(ア) 紙の本・雑誌</label>
              <label><input type="checkbox" name="media_pc" value="1">(イ) PC</label>
              <label><input type="checkbox" name="media_mobile" value="1">(ウ) スマートフォン・タブレット</label>
            </div>
          </div>

          <div class="form-item">
            <p class="form-item-title">Q7. タイポグラフィ（書体デザイン）やDTP（デスクトップパブリッシング）、Webデザインに関する専門的な学習・業務経験はありますか？</p>
            <div class="form-inline-options">
              <label><input type="radio" name="design_experience" value="ある" required>ある</label>
              <label><input type="radio" name="design_experience" value="ない" required>ない</label>
            </div>
          </div>
        </div>

        <!-- フォントごとの評価 -->
        <div class="survey-section">
          <h3>【フォントごとの評価】</h3>
          <p style="margin-top:0;">実験でお読みいただいた3種類の書体スタイルについてお伺いします。下の見本を参考に、それぞれの印象を評価してください。</p>

          <div class="cond-eval-card">
            <h4>条件A（UDフォント）について</h4>
            <div class="cond-sample-text">${buildTextHTML(sampleSegments, "UD")}</div>
            <table class="likert7-table">
              <thead>${buildLikert7Header()}</thead>
              <tbody>
                ${buildLikert7Row("condA_readability", "Q1. 文字は読みやすかったですか。（7段階評価）")}
                ${buildLikert7Row("condA_comprehension", "Q2. 文章の内容・心情が頭に入りやすかったですか。（7段階評価）")}
                ${buildLikert7Row("condA_fatigue", "Q3. 読んでいて目が疲れにくかったですか。（7段階評価）")}
              </tbody>
            </table>
          </div>

          <div class="cond-eval-card">
            <h4>条件B（感情に合わせて変えたフォント）について</h4>
            <div class="cond-sample-text">${buildTextHTML(sampleSegments, "Match")}</div>
            <table class="likert7-table">
              <thead>${buildLikert7Header()}</thead>
              <tbody>
                ${buildLikert7Row("condB_readability", "Q4. 文字は読みやすかったですか。（7段階評価）")}
                ${buildLikert7Row("condB_comprehension", "Q5. 文章の内容・心情が頭に入りやすかったですか。（7段階評価）")}
                ${buildLikert7Row("condB_fatigue", "Q6. 読んでいて目が疲れにくかったですか。（7段階評価）")}
              </tbody>
            </table>
          </div>

          <div class="cond-eval-card">
            <h4>条件C（感情とは関係ないフォント）について</h4>
            <div class="cond-sample-text">${buildTextHTML(sampleSegments, "Mismatch")}</div>
            <table class="likert7-table">
              <thead>${buildLikert7Header()}</thead>
              <tbody>
                ${buildLikert7Row("condC_readability", "Q7. 文字は読みやすかったですか。（7段階評価）")}
                ${buildLikert7Row("condC_comprehension", "Q8. 文章の内容・心情が頭に入りやすかったですか。（7段階評価）")}
                ${buildLikert7Row("condC_fatigue", "Q9. 読んでいて目が疲れにくかったですか。（7段階評価）")}
              </tbody>
            </table>
          </div>
        </div>

        <!-- フォントの比較評価 -->
        <div class="survey-section">
          <h3>【フォントの比較評価】</h3>

          <div class="form-item">
            <p class="form-item-title">Q1. 全体として、どのフォントのほうが読みやすいと感じましたか。条件A、B、Cに順位をつけてください。</p>
            <div class="rank-row">
              <label>条件A：
                <select name="rank_condA" class="rank-select" required>
                  <option value="">選択</option>
                  <option value="1">1位</option>
                  <option value="2">2位</option>
                  <option value="3">3位</option>
                </select>
              </label>
              <label>条件B：
                <select name="rank_condB" class="rank-select" required>
                  <option value="">選択</option>
                  <option value="1">1位</option>
                  <option value="2">2位</option>
                  <option value="3">3位</option>
                </select>
              </label>
              <label>条件C：
                <select name="rank_condC" class="rank-select" required>
                  <option value="">選択</option>
                  <option value="1">1位</option>
                  <option value="2">2位</option>
                  <option value="3">3位</option>
                </select>
              </label>
            </div>
            <p id="rank-status-msg" class="rank-msg"></p>
          </div>

          <div class="form-item">
            <p class="form-item-title">Q2. 今後、文章を読む際に使用したいと思うのはどのフォントですか。</p>
            <div class="form-inline-options" style="flex-direction:column; gap:6px;">
              <label><input type="radio" name="preferred_future_font" value="UD" required>条件A（UDフォント）</label>
              <label><input type="radio" name="preferred_future_font" value="Match" required>条件B（感情に合わせて変えたフォント）</label>
              <label><input type="radio" name="preferred_future_font" value="Mismatch" required>条件C（感情とは関係ないフォント）</label>
            </div>
          </div>

          <div class="form-item">
            <p class="form-item-title">Q3. 条件B、Cは書体が変化しています。読書中にその変化に気づきましたか。（7段階評価）</p>
            <table class="likert7-table">
              <thead>${buildLikert7Header("まったく<br>気づかなかった", "非常に<br>気づいた")}</thead>
              <tbody>
                ${buildLikert7Row("noticed_font_change", "読書中の書体の変化に気づいた")}
              </tbody>
            </table>
          </div>
        </div>

        <!-- 自由記述 -->
        <div class="survey-section">
          <h3>【自由記述】</h3>
          <div class="form-item" style="margin-bottom:4px;">
            <p class="form-item-title">Q1. 今回の実験で、気づいたことや感想などがあれば教えてください。（読み心地の感想など）</p>
            <textarea name="free_comment" rows="4" class="form-text-input" style="width:100%; box-sizing:border-box;" placeholder="自由にご記入ください"></textarea>
          </div>
        </div>
      </div>
    `,
    button_label: "回答を送信して実験を終了する",
    on_load: () => {
      const rankSelects = Array.from(document.querySelectorAll(".rank-select"));
      const rankMsg = document.getElementById("rank-status-msg");
      const submitBtn = document.getElementById("jspsych-survey-html-form-next");

      const validateRanks = () => {
        const counts = { "1": 0, "2": 0, "3": 0 };
        let missing = 0;

        rankSelects.forEach((sel) => {
          if (sel.value) {
            counts[sel.value] = (counts[sel.value] || 0) + 1;
          } else {
            missing++;
          }
        });

        let hasDup = false;
        rankSelects.forEach((sel) => {
          if (sel.value && counts[sel.value] > 1) {
            hasDup = true;
            sel.classList.add("has-error");
          } else {
            sel.classList.remove("has-error");
          }
        });

        if (submitBtn) {
          submitBtn.disabled = hasDup || missing > 0;
        }

        if (rankMsg) {
          if (hasDup) {
            rankMsg.style.color = "#b91c1c";
            rankMsg.textContent = "同じ順位が重複しています。1位・2位・3位が1つずつになるよう選んでください。";
          } else if (missing > 0) {
            rankMsg.style.color = "#475569";
            rankMsg.textContent = "条件A・B・Cすべての順位を選択してください。";
          } else {
            rankMsg.style.color = "#15803d";
            rankMsg.textContent = "順位の入力が完了しました。";
          }
        }
      };

      rankSelects.forEach((sel) => sel.addEventListener("change", validateRanks));
      validateRanks();
    },
    on_finish: (data) => {
      if (data.skipped || !data.response) {
        experimentState.surveyResult = null;
      } else {
        experimentState.surveyResult = data.response;
      }
    }
  });

  // ------------------------------------------
  // [8] 実験終了・データ自動送信画面
  // ------------------------------------------
  let isSubmitted = false;
  let submissionTimestamp = null;

  timeline.push({
    type: jsPsychHtmlButtonResponse,
    on_start: () => {
      updateControlBar({ showSkip: false, showAbort: false });
    },
    stimulus: `
      <div class="instruction-box" style="text-align:center;">
        <h2>実験はすべて終了です</h2>
        <p id="upload-status" style="font-weight:bold; color:#2b6cb0; margin:20px 0;">
          結果データを送信しています。このまま数秒お待ちください…
        </p>
        <div id="upload-actions" style="margin-top:20px; display:flex; gap:12px; justify-content:center; flex-wrap:wrap;"></div>
      </div>
    `,
    choices: [],
    on_load: () => {
      const statusEl = document.getElementById("upload-status");
      const actionsEl = document.getElementById("upload-actions");

      const getPayload = () => {
        if (!submissionTimestamp) {
          submissionTimestamp = Date.now();
        }
        return buildSubmissionPayload(submissionTimestamp);
      };

      const appendFallbackCSVButtons = (payload) => {
        const qBtn = document.createElement("button");
        qBtn.type = "button";
        qBtn.className = "ctrl-btn ctrl-abort-btn";
        qBtn.style.padding = "10px 18px";
        qBtn.textContent = "問題データCSVをダウンロード";
        qBtn.addEventListener("click", () => downloadCSV(payload.questions_filename, payload.questions_csv));
        actionsEl.appendChild(qBtn);

        const mBtn = document.createElement("button");
        mBtn.type = "button";
        mBtn.className = "ctrl-btn ctrl-abort-btn";
        mBtn.style.padding = "10px 18px";
        mBtn.textContent = "フォント設定CSVをダウンロード";
        mBtn.addEventListener("click", () => downloadCSV(payload.font_mapping_filename, payload.font_mapping_csv));
        actionsEl.appendChild(mBtn);

        const sBtn = document.createElement("button");
        sBtn.type = "button";
        sBtn.className = "ctrl-btn ctrl-abort-btn";
        sBtn.style.padding = "10px 18px";
        sBtn.textContent = "アンケートCSVをダウンロード";
        sBtn.addEventListener("click", () => downloadCSV(payload.survey_filename, payload.survey_csv));
        actionsEl.appendChild(sBtn);
      };

      const runUpload = async () => {
        if (isSubmitted) return;
        const payload = getPayload();

        if (experimentState.demoMode && !CONFIG.SEND_DEMO_DATA) {
          statusEl.style.color = "#475569";
          statusEl.innerHTML = "デモモードのため自動送信はスキップされました。<br>下のボタンから3種類のCSV出力を確認できます。";
          actionsEl.innerHTML = "";
          appendFallbackCSVButtons(payload);
          return;
        }

        statusEl.style.color = "#2b6cb0";
        statusEl.textContent = "結果データを送信しています。このまま数秒お待ちください…";
        actionsEl.innerHTML = "";

        try {
          await sendResultsToGAS(payload);
          isSubmitted = true;
          statusEl.style.color = "#15803d";
          statusEl.innerHTML = "データの送信が完了しました。<br>ご協力ありがとうございました。このタブを閉じて終了してください。";
        } catch (err) {
          console.error(err);
          statusEl.style.color = "#b91c1c";
          statusEl.innerHTML = "データの自動送信に失敗しました（通信環境等を確認してください）。<br>「再送信する」を押すか、3種類のCSVをダウンロードして実験者へご提出ください。";

          const retryBtn = document.createElement("button");
          retryBtn.type = "button";
          retryBtn.className = "primary-btn";
          retryBtn.style.padding = "10px 20px";
          retryBtn.style.fontSize = "15px";
          retryBtn.textContent = "再送信する";
          retryBtn.addEventListener("click", runUpload);
          actionsEl.appendChild(retryBtn);

          appendFallbackCSVButtons(payload);
        }
      };

      runUpload();
    }
  });

  jsPsychInstance.run(timeline);
}

// 実行開始
window.addEventListener("DOMContentLoaded", initExperiment);