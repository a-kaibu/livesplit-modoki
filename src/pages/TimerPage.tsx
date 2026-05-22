import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ChangeEvent, KeyboardEvent } from "react";
import {
  Download,
  FileUp,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  SkipForward,
  Trash2,
} from "lucide-react";

type TimerStatus = "idle" | "running" | "paused" | "finished";

type Split = {
  id: string;
  name: string;
  icon: string;
  pbTime: number | null;
};

type RunConfig = {
  title: string;
  category: string;
  startOffset: number;
  splits: Split[];
};

type EditableSplit = {
  id: string;
  name: string;
  icon: string;
  pbText: string;
};

type EditableConfig = {
  title: string;
  category: string;
  startOffsetText: string;
  splits: EditableSplit[];
};

const liveDeltaLeadSeconds = 30;
const storageKey = "livesplit-modoki:run-config";

const initialConfig: RunConfig = {
  title: "Any% Run",
  category: "LiveSplit Modoki",
  startOffset: 0,
  splits: [
    { id: crypto.randomUUID(), name: "Start", icon: "", pbTime: 92.43 },
    {
      id: crypto.randomUUID(),
      name: "Mid Game",
      icon: "",
      pbTime: 284.1,
    },
    { id: crypto.randomUUID(), name: "Finale", icon: "", pbTime: 421.76 },
  ],
};

function loadStoredConfig() {
  try {
    const stored = window.localStorage.getItem(storageKey);
    return stored === null ? initialConfig : parseImportedConfig(JSON.parse(stored) as unknown);
  } catch {
    return initialConfig;
  }
}

function formatTime(
  value: number | null,
  options: { signed?: boolean; compact?: boolean; fractions?: boolean } = {},
) {
  if (value === null || !Number.isFinite(value)) {
    return "-";
  }

  const sign = value < 0 ? "-" : options.signed ? "+" : "";
  const absolute = Math.abs(value);
  const totalSeconds = Math.floor(absolute);
  const centiseconds = Math.floor((absolute - totalSeconds) * 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  const suffix = options.fractions === true ? `.${centiseconds.toString().padStart(2, "0")}` : "";

  if (hours === 0) {
    return `${sign}${minutes}:${seconds.toString().padStart(2, "0")}${suffix}`;
  }

  return `${sign}${hours}:${minutes.toString().padStart(2, "0")}:${seconds
    .toString()
    .padStart(2, "0")}${suffix}`;
}

function formatMainTimeParts(value: number) {
  const absolute = Math.max(0, value);
  const totalSeconds = Math.floor(absolute);
  const centiseconds = Math.floor((absolute - totalSeconds) * 100);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const main =
    hours > 0
      ? `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`
      : totalMinutes > 0
        ? `${totalMinutes}:${seconds.toString().padStart(2, "0")}`
        : `${seconds}`;

  return {
    main,
    fraction: centiseconds.toString().padStart(2, "0"),
  };
}

function formatDelta(value: number | null) {
  if (value === null || !Number.isFinite(value)) {
    return "";
  }

  const sign = value < 0 ? "-" : "+";
  return `${sign}${Math.abs(value).toFixed(1)}`;
}

function parseTime(input: string) {
  const trimmed = input.trim();

  if (trimmed === "") {
    return null;
  }

  const parts = trimmed.split(":");

  if (parts.length > 3 || parts.some((part) => part.trim() === "")) {
    return Number.NaN;
  }

  const values = parts.map((part) => Number(part));

  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    return Number.NaN;
  }

  if (values.length === 1) {
    return values[0];
  }

  if (values.length === 2) {
    return values[0] * 60 + values[1];
  }

  return values[0] * 3600 + values[1] * 60 + values[2];
}

function toEditable(config: RunConfig): EditableConfig {
  return {
    title: config.title,
    category: config.category,
    startOffsetText: config.startOffset === 0 ? "" : formatTime(config.startOffset),
    splits: config.splits.map((split) => ({
      id: split.id,
      name: split.name,
      icon: split.icon,
      pbText: split.pbTime === null ? "" : formatTime(split.pbTime),
    })),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, key: string, fallback: string) {
  const value = record[key];
  return typeof value === "string" ? value : fallback;
}

function readNullableNumber(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function readSplitTime(record: Record<string, unknown>) {
  const time = readNullableNumber(record, "time");
  return time ?? readNullableNumber(record, "pbTime");
}

function parseImportedConfig(value: unknown): RunConfig {
  if (!isRecord(value)) {
    throw new Error("JSONの形式が正しくありません。");
  }

  const rawSplits = value.splits;

  if (!Array.isArray(rawSplits) || rawSplits.length === 0) {
    throw new Error("区間が1つ以上必要です。");
  }

  const splits = rawSplits.map((item, index) => {
    if (!isRecord(item)) {
      throw new Error(`区間${index + 1}の形式が正しくありません。`);
    }

    const name = readString(item, "name", "").trim();

    if (name === "") {
      throw new Error(`区間${index + 1}の名前が空です。`);
    }

    return {
      id: readString(item, "id", crypto.randomUUID()),
      name,
      icon: readString(item, "icon", ""),
      pbTime: readSplitTime(item),
    };
  });

  const startOffset =
    typeof value.startOffset === "number" && value.startOffset >= 0 ? value.startOffset : 0;

  return {
    title: readString(value, "title", "Imported Run"),
    category: readString(value, "category", ""),
    startOffset,
    splits,
  };
}

function validateDraft(draft: EditableConfig): RunConfig {
  const title = draft.title.trim() || "Untitled Run";
  const category = draft.category.trim();
  const startOffset = parseTime(draft.startOffsetText) ?? 0;

  if (!Number.isFinite(startOffset)) {
    throw new Error("開始経過の時間形式が正しくありません。");
  }

  if (draft.splits.length === 0) {
    throw new Error("区間は1つ以上必要です。");
  }

  const splits = draft.splits.map((split, index) => {
    const name = split.name.trim();
    const pbTime = parseTime(split.pbText);

    if (name === "") {
      throw new Error(`区間${index + 1}の名前が空です。`);
    }

    if (!Number.isFinite(pbTime ?? 0)) {
      throw new Error(`区間${index + 1}のタイミングが正しくありません。`);
    }

    return {
      id: split.id,
      name,
      icon: split.icon.trim(),
      pbTime,
    };
  });

  return { title, category, startOffset, splits };
}

function getSegmentTime(times: Array<number | null>, index: number, startOffset: number) {
  const current = times[index];

  if (current === null) {
    return null;
  }

  const previous = index === 0 ? startOffset : times[index - 1];
  return current - (previous ?? startOffset);
}

function getPbSegmentTime(splits: Split[], index: number, startOffset: number) {
  const current = splits[index]?.pbTime ?? null;

  if (current === null) {
    return null;
  }

  const previous = index === 0 ? startOffset : splits[index - 1]?.pbTime;
  return current - (previous ?? startOffset);
}

function isTextInput(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable;
}

function splitIconStyle(index: number): CSSProperties {
  return { "--split-hue": `${(index * 41 + 8) % 360}deg` } as CSSProperties;
}

function serializeConfig(config: RunConfig) {
  return {
    title: config.title,
    category: config.category,
    startOffset: config.startOffset,
    splits: config.splits.map((split) => ({
      id: split.id,
      name: split.name,
      icon: split.icon,
      time: split.pbTime,
    })),
  };
}

export function TimerPage() {
  const [config, setConfig] = useState(loadStoredConfig);
  const [draft, setDraft] = useState(() => toEditable(config));
  const [status, setStatus] = useState<TimerStatus>("idle");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [splitTimes, setSplitTimes] = useState<Array<number | null>>(() =>
    config.splits.map(() => null),
  );
  const [baseElapsed, setBaseElapsed] = useState(config.startOffset);
  const [startMark, setStartMark] = useState<number | null>(null);
  const [now, setNow] = useState(performance.now());
  const [isEditing, setIsEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const elapsed =
    status === "running" && startMark !== null
      ? baseElapsed + (now - startMark) / 1000
      : baseElapsed;

  const finalPb = config.splits.at(-1)?.pbTime ?? null;
  const delta = finalPb === null ? null : elapsed - finalPb;
  const mainTimeParts = formatMainTimeParts(elapsed);
  const lastCompletedIndex = splitTimes.findLastIndex((time) => time !== null);
  const previousSegmentDelta =
    lastCompletedIndex === -1
      ? null
      : (() => {
          const segment = getSegmentTime(splitTimes, lastCompletedIndex, config.startOffset);
          const pbSegment = getPbSegmentTime(config.splits, lastCompletedIndex, config.startOffset);
          return segment === null || pbSegment === null ? null : segment - pbSegment;
        })();

  const possibleTimeSave = useMemo(() => {
    if (status !== "finished" || finalPb === null) {
      return null;
    }

    return elapsed - finalPb;
  }, [elapsed, finalPb, status]);
  const comparisonDelta = possibleTimeSave ?? previousSegmentDelta;
  const shownTitle = isEditing ? draft.title : config.title;
  const shownCategory = isEditing ? draft.category : config.category;

  useEffect(() => {
    window.localStorage.setItem(storageKey, JSON.stringify(config));
  }, [config]);

  useEffect(() => {
    if (status !== "running") {
      return;
    }

    const interval = window.setInterval(() => {
      setNow(performance.now());
    }, 31);

    return () => window.clearInterval(interval);
  }, [status]);

  useEffect(() => {
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (isTextInput(event.target)) {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        handleSplitAction();
      }

      if (event.key.toLowerCase() === "p") {
        event.preventDefault();
        handlePauseToggle();
      }

      if (event.key === "Escape") {
        event.preventDefault();
        handleReset();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  function resetRun(nextConfig = config) {
    setStatus("idle");
    setCurrentIndex(0);
    setSplitTimes(nextConfig.splits.map(() => null));
    setBaseElapsed(nextConfig.startOffset);
    setStartMark(null);
    setNow(performance.now());
  }

  function handleSplitAction() {
    if (isEditing) {
      return;
    }

    if (status === "idle" || status === "finished") {
      resetRun(config);
      setStatus("running");
      setBaseElapsed(config.startOffset);
      setStartMark(performance.now());
      setMessage(null);
      return;
    }

    if (status === "paused") {
      setStatus("running");
      setStartMark(performance.now());
      return;
    }

    const capturedElapsed = elapsed;
    const nextTimes = [...splitTimes];
    nextTimes[currentIndex] = capturedElapsed;
    setSplitTimes(nextTimes);

    if (currentIndex < config.splits.length - 1) {
      setCurrentIndex((index) => index + 1);
      return;
    }

    setStatus("finished");
    setBaseElapsed(capturedElapsed);
    setStartMark(null);
    applyRecordUpdates(nextTimes, capturedElapsed);
  }

  function applyRecordUpdates(times: Array<number | null>, finalTime: number) {
    const shouldUpdatePb = finalPb === null || finalTime < finalPb;

    if (!shouldUpdatePb) {
      return;
    }

    const ok = window.confirm("今回の通過タイムを基準タイムとして反映しますか？");

    if (!ok) {
      return;
    }

    const nextConfig = {
      ...config,
      splits: config.splits.map((split, index) => ({
        ...split,
        pbTime: shouldUpdatePb ? times[index] : split.pbTime,
      })),
    };

    setConfig(nextConfig);
    setDraft(toEditable(nextConfig));
    setMessage("基準タイムを更新しました。必要ならJSONでエクスポートしてください。");
  }

  function handlePauseToggle() {
    if (status === "running") {
      setBaseElapsed(elapsed);
      setStartMark(null);
      setStatus("paused");
      return;
    }

    if (status === "paused") {
      setStartMark(performance.now());
      setStatus("running");
    }
  }

  function handleReset() {
    if (status === "idle") {
      resetRun();
      return;
    }

    if (window.confirm("現在の走行をリセットしますか？")) {
      resetRun();
    }
  }

  function handleApplyDraft() {
    try {
      const nextConfig = validateDraft(draft);
      setConfig(nextConfig);
      setDraft(toEditable(nextConfig));
      setIsEditing(false);
      setMessage("設定を反映しました。");
      resetRun(nextConfig);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "設定を反映できませんでした。");
    }
  }

  function updateDraftSplit(id: string, key: keyof EditableSplit, value: string) {
    setDraft((current) => ({
      ...current,
      splits: current.splits.map((split) => (split.id === id ? { ...split, [key]: value } : split)),
    }));
  }

  function moveSplit(index: number, direction: -1 | 1) {
    setDraft((current) => {
      const target = index + direction;

      if (target < 0 || target >= current.splits.length) {
        return current;
      }

      const splits = [...current.splits];
      const [item] = splits.splice(index, 1);
      splits.splice(target, 0, item);
      return { ...current, splits };
    });
  }

  function removeSplit(id: string) {
    setDraft((current) => ({
      ...current,
      splits: current.splits.filter((split) => split.id !== id),
    }));
  }

  function addSplit() {
    setDraft((current) => ({
      ...current,
      splits: [
        ...current.splits,
        {
          id: crypto.randomUUID(),
          name: `Split ${current.splits.length + 1}`,
          icon: "",
          pbText: "",
        },
      ],
    }));
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(serializeConfig(config), null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${config.title.replaceAll(/[\\/:*?"<>|]/g, "_") || "run"}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function importJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.addEventListener("load", () => {
      try {
        const text = typeof reader.result === "string" ? reader.result : "";
        const imported = parseImportedConfig(JSON.parse(text) as unknown);
        setConfig(imported);
        setDraft(toEditable(imported));
        resetRun(imported);
        setIsEditing(false);
        setMessage("JSONを読み込みました。");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "JSONを読み込めませんでした。");
      } finally {
        event.target.value = "";
      }
    });
    reader.readAsText(file);
  }

  function handleButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === " ") {
      event.preventDefault();
    }
  }

  return (
    <main className="shell">
      <div className="app-stack">
        <div className="manager-bar">
          <button type="button" title="Import JSON" onClick={() => fileInputRef.current?.click()}>
            <FileUp size={16} />
            Import
          </button>
          <button type="button" title="Export JSON" onClick={exportJson}>
            <Download size={16} />
            Export
          </button>
          <button
            type="button"
            title={isEditing ? "Save edits" : "Edit splits"}
            onClick={isEditing ? handleApplyDraft : () => setIsEditing(true)}
          >
            {isEditing ? <Save size={16} /> : <Pencil size={16} />}
            {isEditing ? "Save" : "Edit"}
          </button>
          <input
            ref={fileInputRef}
            className="hidden-file"
            type="file"
            accept="application/json,.json"
            onChange={importJson}
          />
        </div>
        <section className="timer-window" aria-label="LiveSplit style timer">
          <header className="titlebar">
            <div className="run-badge" aria-hidden="true">
              LS
            </div>
            <div>
              <input
                className="run-title"
                value={shownTitle}
                disabled={!isEditing}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, title: event.target.value }))
                }
                aria-label="Run title"
              />
              <input
                className="run-category"
                value={shownCategory}
                disabled={!isEditing}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, category: event.target.value }))
                }
                aria-label="Category"
              />
            </div>
          </header>

          {message ? <div className="message">{message}</div> : null}

          {isEditing ? (
            <div className="split-header">
              <span>Segment</span>
              <span>Icon</span>
              <span>Time</span>
            </div>
          ) : null}

          <div className="split-list">
            {isEditing
              ? draft.splits.map((split, index) => (
                  <div className="split-row edit-row" key={split.id}>
                    <input
                      value={split.name}
                      onChange={(event) => updateDraftSplit(split.id, "name", event.target.value)}
                      aria-label={`Split ${index + 1} name`}
                    />
                    <input
                      value={split.icon}
                      onChange={(event) => updateDraftSplit(split.id, "icon", event.target.value)}
                      placeholder="Icon URL"
                      aria-label={`Split ${index + 1} icon URL`}
                    />
                    <input
                      value={split.pbText}
                      onChange={(event) => updateDraftSplit(split.id, "pbText", event.target.value)}
                      placeholder="Time"
                      aria-label={`Split ${index + 1} timing`}
                    />
                    <div className="split-actions">
                      <button type="button" onClick={() => moveSplit(index, -1)} title="Move up">
                        ↑
                      </button>
                      <button type="button" onClick={() => moveSplit(index, 1)} title="Move down">
                        ↓
                      </button>
                      <button type="button" onClick={() => removeSplit(split.id)} title="Remove">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              : config.splits.map((split, index) => {
                  const recorded = splitTimes[index];
                  const activeTime =
                    index === currentIndex && status === "running" ? elapsed : null;
                  const shouldShowActiveDelta =
                    activeTime !== null &&
                    split.pbTime !== null &&
                    Math.abs(activeTime - split.pbTime) <= liveDeltaLeadSeconds;
                  const comparableTime = recorded ?? (shouldShowActiveDelta ? activeTime : null);
                  const rowDelta =
                    split.pbTime === null || comparableTime === null
                      ? null
                      : comparableTime - split.pbTime;

                  return (
                    <div
                      className={`split-row run-row ${
                        index === currentIndex && status === "running" ? "current" : ""
                      } ${recorded !== null ? "done" : ""}`}
                      key={split.id}
                    >
                      {split.icon === "" ? (
                        <span
                          className="split-icon"
                          style={splitIconStyle(index)}
                          aria-hidden="true"
                        >
                          {index + 1}
                        </span>
                      ) : (
                        <img className="split-icon image-icon" src={split.icon} alt="" />
                      )}
                      <span className="split-name">{split.name}</span>
                      <span
                        className={`delta ${rowDelta !== null && rowDelta <= 0 ? "ahead" : "behind"}`}
                      >
                        {formatDelta(rowDelta)}
                      </span>
                      <span className="best-time">
                        {formatTime(split.pbTime, { compact: true })}
                      </span>
                    </div>
                  );
                })}
          </div>

          {isEditing ? (
            <section className="editor-panel" aria-label="Split editor">
              <label>
                Start offset
                <input
                  value={draft.startOffsetText}
                  placeholder="0:00.00"
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, startOffsetText: event.target.value }))
                  }
                />
              </label>
              <button type="button" onClick={addSplit}>
                <Plus size={16} />
                Add split
              </button>
            </section>
          ) : null}

          <footer className="timer-footer">
            <div className={`main-time ${delta !== null && delta <= 0 ? "ahead" : "behind"}`}>
              <span className="main-time-core">{mainTimeParts.main}</span>
              <span className="main-time-dot">.</span>
              <span className="main-time-fraction">{mainTimeParts.fraction}</span>
            </div>
            <div className="comparison">
              <span>Previous Segment</span>
              <span
                className={comparisonDelta !== null && comparisonDelta <= 0 ? "ahead" : "behind"}
              >
                {formatDelta(comparisonDelta)}
              </span>
            </div>
            <div className="controls">
              <button type="button" onClick={handleSplitAction} onKeyDown={handleButtonKeyDown}>
                {status === "running" ? <SkipForward size={18} /> : <Play size={18} />}
                {status === "running" ? "Split" : "Start"}
              </button>
              <button
                type="button"
                onClick={handlePauseToggle}
                disabled={status === "idle" || status === "finished"}
              >
                <Pause size={18} />
                Pause
              </button>
              <button type="button" onClick={handleReset}>
                <RotateCcw size={18} />
                Restart
              </button>
            </div>
          </footer>
        </section>
      </div>
    </main>
  );
}
