const MODEL = "gpt-4.1";

const state = {
  sourceLines: [],
  translations: [],
  referenceText: "",
  sourceName: ""
};

const elements = {
  apiKey: document.getElementById("apiKey"),
  targetLang: document.getElementById("targetLang"),
  sourceFile: document.getElementById("sourceFile"),
  refFile: document.getElementById("refFile"),
  sourceEncoding: document.getElementById("sourceEncoding"),
  refEncoding: document.getElementById("refEncoding"),
  loadBtn: document.getElementById("loadBtn"),
  translateBtn: document.getElementById("translateBtn"),
  cancelBtn: document.getElementById("cancelBtn"),
  downloadBtn: document.getElementById("downloadBtn"),
  sourceList: document.getElementById("sourceList"),
  translationList: document.getElementById("translationList"),
  overwriteToggle: document.getElementById("overwriteToggle"),
  autoTargetToggle: document.getElementById("autoTargetToggle"),
  skipEmptyToggle: document.getElementById("skipEmptyToggle"),
  statusText: document.getElementById("statusText")
};

let abortController = null;

function setStatus(message) {
  elements.statusText.textContent = message;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function loadStoredApiKey() {
  const saved = localStorage.getItem("openai_api_key");
  if (saved) {
    elements.apiKey.value = saved;
  }
}

function storeApiKey(value) {
  if (value) {
    localStorage.setItem("openai_api_key", value);
  } else {
    localStorage.removeItem("openai_api_key");
  }
}

function splitLines(text) {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
}

function normalizeEncoding(name) {
  if (!name) return "utf-8";
  const upper = name.toUpperCase();
  if (upper.includes("SHIFT") || upper.includes("SJIS") || upper.includes("WINDOWS-31J")) {
    return "shift_jis";
  }
  if (upper.includes("EUC")) {
    return "euc-jp";
  }
  if (upper.includes("UTF-8") || upper.includes("UTF8")) {
    return "utf-8";
  }
  return "utf-8";
}

async function decodeFile(file, encoding) {
  const buffer = await file.arrayBuffer();
  const selected = encoding && encoding !== "auto" ? encoding : null;
  let finalEncoding = selected;

  if (!finalEncoding && typeof jschardet !== "undefined") {
    const detection = jschardet.detect(new Uint8Array(buffer));
    if (detection && detection.encoding) {
      finalEncoding = normalizeEncoding(detection.encoding);
    }
  }

  try {
    return new TextDecoder(finalEncoding || "utf-8").decode(buffer);
  } catch (err) {
    return new TextDecoder("utf-8").decode(buffer);
  }
}

async function readDocxText(file) {
  const buffer = await file.arrayBuffer();
  const result = await window.mammoth.extractRawText({ arrayBuffer: buffer });
  return result.value || "";
}

async function readFileText(file, encoding) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".docx")) {
    return readDocxText(file);
  }
  return decodeFile(file, encoding);
}

function inferTargetLang(source) {
  const hasJapanese = /[\u3040-\u30ff\u3400-\u9fff]/.test(source);
  return hasJapanese ? "English" : "Japanese";
}

function buildRows() {
  elements.sourceList.innerHTML = "";
  elements.translationList.innerHTML = "";

  state.sourceLines.forEach((line, index) => {
    const row = document.createElement("div");
    row.className = "row";

    const idx = document.createElement("div");
    idx.className = "index";
    idx.textContent = String(index + 1).padStart(3, "0");

    const sourceArea = document.createElement("textarea");
    sourceArea.value = line;
    sourceArea.readOnly = true;

    row.appendChild(idx);
    row.appendChild(sourceArea);
    elements.sourceList.appendChild(row);

    const tRow = document.createElement("div");
    tRow.className = "row";

    const tIdx = document.createElement("div");
    tIdx.className = "index";
    tIdx.textContent = String(index + 1).padStart(3, "0");

    const targetArea = document.createElement("textarea");
    targetArea.value = state.translations[index] || "";
    targetArea.addEventListener("input", () => {
      state.translations[index] = targetArea.value;
    });

    tRow.appendChild(tIdx);
    tRow.appendChild(targetArea);
    elements.translationList.appendChild(tRow);
  });
}

async function loadSource() {
  const file = elements.sourceFile.files[0];
  if (!file) {
    setStatus("Pick a source file first.");
    return;
  }

  const text = await readFileText(file, elements.sourceEncoding.value);
  state.sourceLines = splitLines(text);
  state.translations = state.sourceLines.map(() => "");
  state.sourceName = file.name;
  buildRows();
  setStatus(`Loaded ${state.sourceLines.length} lines.`);
}

async function loadReference() {
  const files = Array.from(elements.refFile.files || []);
  if (files.length === 0) {
    state.referenceText = "";
    return;
  }

  const chunks = [];
  for (const file of files) {
    const text = await readFileText(file, elements.refEncoding.value);
    chunks.push(`---- ${file.name} ----\n${text}`);
  }
  state.referenceText = chunks.join("\n\n");
  const label = files.length === 1 ? "file" : "files";
  setStatus(`Reference ${label} loaded (${files.length}).`);
}

async function translateAll() {
  const apiKey = elements.apiKey.value.trim();
  if (!apiKey) {
    setStatus("API key is required.");
    return;
  }

  if (state.sourceLines.length === 0) {
    setStatus("Load a source file first.");
    return;
  }

  abortController = new AbortController();

  const targetLang = elements.targetLang.value.trim() || "Japanese";
  const overwrite = elements.overwriteToggle.checked;
  const autoTarget = elements.autoTargetToggle.checked;
  const skipEmpty = elements.skipEmptyToggle.checked;

  setStatus("Translating...");

  for (let i = 0; i < state.sourceLines.length; i += 1) {
    if (abortController.signal.aborted) {
      setStatus("Translation canceled.");
      return;
    }

    const source = state.sourceLines[i];
    if (skipEmpty && source.trim() === "") {
      state.translations[i] = "";
      updateRow(i);
      continue;
    }

    if (!overwrite && state.translations[i]) {
      continue;
    }

    try {
      const lineTarget = autoTarget ? inferTargetLang(source) : targetLang;
      const translated = await requestTranslation({
        apiKey,
        model: MODEL,
        targetLang: lineTarget,
        source,
        referenceText: state.referenceText,
        signal: abortController.signal
      });
      state.translations[i] = translated;
      updateRow(i);
      setStatus(`Translated ${i + 1} / ${state.sourceLines.length}`);
    } catch (err) {
      if (abortController.signal.aborted) {
        setStatus("Translation canceled.");
        return;
      }
      setStatus(`Error on line ${i + 1}: ${err.message}`);
      return;
    }
  }

  setStatus("Translation complete.");
}

function updateRow(index) {
  const row = elements.translationList.children[index];
  if (!row) return;
  const area = row.querySelector("textarea");
  if (area) {
    area.value = state.translations[index] || "";
  }
}

async function requestTranslation({ apiKey, model, targetLang, source, referenceText, signal }) {
  const jaTone = targetLang === "Japanese"
    ? " Use a formal, objective Japanese style suitable for reports/contracts. Avoid desu/masu endings; prefer dearu tone."
    : "";
  const messages = [
    {
      role: "system",
      content: `You are a translation assistant. Translate the input into ${targetLang}.${jaTone} Preserve meaning, tone, and formatting. Return only the translated text.`
    }
  ];

  if (referenceText && referenceText.trim()) {
    messages.push({
      role: "system",
      content: `Reference material (use for terminology/context only, do not translate it):\n${referenceText}`
    });
  }

  messages.push({ role: "user", content: source });

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2
    }),
    signal
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "API error");
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("Empty response");
  }

  return content.trim();
}

function downloadTranslations() {
  if (state.translations.length === 0) {
    setStatus("Nothing to download yet.");
    return;
  }

  const baseName = state.sourceName ? state.sourceName.replace(/\.[^.]+$/, "") : "translated";
  const isDocx = state.sourceName && state.sourceName.toLowerCase().endsWith(".docx");
  const meta = {
    sourceName: state.sourceName,
    sourceType: isDocx ? "docx" : "text",
    createdAt: new Date().toISOString(),
    sourceLineCount: state.sourceLines.length,
    lines: state.translations
  };
  const jsonBlob = new Blob([JSON.stringify(meta, null, 2)], {
    type: "application/json"
  });
  downloadBlob(jsonBlob, `${baseName}-translations.json`);

  if (isDocx && window.docx) {
    const paragraphs = state.translations.map((line) => new window.docx.Paragraph(line));
    const doc = new window.docx.Document({
      sections: [{ children: paragraphs }]
    });
    window.docx.Packer.toBlob(doc).then((blob) => {
      downloadBlob(blob, `${baseName}-translated.docx`);
      setStatus("Download ready.");
    });
    return;
  }

  const output = state.translations.join("\n");
  const blob = new Blob([output], { type: "text/plain" });
  downloadBlob(blob, `${baseName}-translated.txt`);
  setStatus("Download ready.");
}

function cancelTranslation() {
  if (abortController) {
    abortController.abort();
  }
}

elements.loadBtn.addEventListener("click", async () => {
  await loadSource();
  await loadReference();
});

elements.sourceFile.addEventListener("change", loadSource);

elements.refFile.addEventListener("change", loadReference);

elements.translateBtn.addEventListener("click", translateAll);

elements.cancelBtn.addEventListener("click", cancelTranslation);

elements.downloadBtn.addEventListener("click", downloadTranslations);

elements.apiKey.addEventListener("input", () => {
  storeApiKey(elements.apiKey.value.trim());
});

loadStoredApiKey();
