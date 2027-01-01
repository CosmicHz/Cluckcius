import { useEffect, useState } from "react";
import { STATE_INFO, stateInfo, type ChickenState } from "../mascot/states";
import type { AppSettings } from "../platform/tauri";
import { describePlace, searchCities } from "../weather/geocode";
import type { Place, Unit } from "../weather/types";
import { Dropdown, type DropdownOption } from "./Dropdown";

/** 小鸡状态的选项，"" 表示跟随温度 */
const LOCK_OPTIONS: DropdownOption[] = [
  { value: "", label: "跟随温度" },
  ...Object.values(STATE_INFO).map((s) => ({ value: s.id, label: s.label })),
];

interface Props {
  unit: Unit;
  onUnit: (unit: Unit) => Promise<void>;
  place: Place;
  onPlace: (place: Place) => Promise<void>;
  lockedState: ChickenState | null;
  onLockedState: (state: ChickenState | null) => Promise<void>;
  settings: AppSettings;
  onPinned: (value: boolean) => Promise<void>;
  onAutostart: (value: boolean) => Promise<void>;
  onRefresh: () => Promise<void>;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

/** 设置面板：城市搜索 / 单位 / 小鸡状态 / 置顶 / 自启 / 刷新 */
export function Settings({
  unit,
  onUnit,
  place,
  onPlace,
  lockedState,
  onLockedState,
  settings,
  onPinned,
  onAutostart,
  onRefresh,
  loading,
  error,
  onClose,
}: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // 搜索防抖
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      setSearchError(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const found = await searchCities(q);
        if (!cancelled) {
          setResults(found);
          setSearchError(null);
        }
      } catch (e) {
        if (!cancelled) setSearchError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const pick = (p: Place) =>
    run(async () => {
      await onPlace(p);
      setQuery("");
      setResults(null);
    });

  return (
    <div className="settings">
      <div className="sectionHeader">
        <h3>设置</h3>
        <button className="textBtn" onClick={onClose}>
          返回
        </button>
      </div>

      <div className="field">
        <span className="fieldLabel">城市</span>
        <span className="fieldValue">{describePlace(place)}</span>
      </div>
      <input
        className="cityInput"
        value={query}
        placeholder="搜索城市，如 深圳"
        onChange={(e) => setQuery(e.target.value)}
        spellCheck={false}
      />
      {searching && <div className="hint">搜索中…</div>}
      {searchError && <div className="hint error">{searchError}</div>}
      {results && !searching && results.length === 0 && <div className="hint">没有找到“{query.trim()}”</div>}
      {results && results.length > 0 && (
        <ul className="cityList">
          {results.map((r) => (
            <li key={`${r.latitude},${r.longitude}`}>
              <button disabled={busy} onClick={() => void pick(r)}>
                {describePlace(r)}
                {r.country && r.country !== "中国" ? ` · ${r.country}` : ""}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="field">
        <span className="fieldLabel">单位</span>
        <div className="segmented" role="group" aria-label="温度单位">
          <button className={unit === "c" ? "on" : ""} onClick={() => void run(() => onUnit("c"))}>
            °C
          </button>
          <button className={unit === "f" ? "on" : ""} onClick={() => void run(() => onUnit("f"))}>
            °F
          </button>
        </div>
      </div>

      <div className="field">
        <span className="fieldLabel">小鸡状态</span>
        <Dropdown
          value={lockedState ?? ""}
          options={LOCK_OPTIONS}
          ariaLabel="小鸡状态"
          disabled={busy}
          onChange={(v) => void run(() => onLockedState(v ? (v as ChickenState) : null))}
        />
      </div>
      {lockedState && <div className="hint">已锁定为「{stateInfo(lockedState).label}」，不再跟温度走</div>}

      <label className="field">
        <span className="fieldLabel">始终置顶</span>
        <input
          type="checkbox"
          checked={settings.pinned}
          disabled={busy}
          onChange={(e) => void run(() => onPinned(e.target.checked))}
        />
      </label>
      <label className="field">
        <span className="fieldLabel">开机自启</span>
        <input
          type="checkbox"
          checked={settings.autostart}
          disabled={busy}
          onChange={(e) => void run(() => onAutostart(e.target.checked))}
        />
      </label>

      <button className="refreshBtn" disabled={loading || busy} onClick={() => void onRefresh()}>
        {loading ? "刷新中…" : "立即刷新"}
      </button>
      {error && <div className="hint error">刷新失败：{error}</div>}
    </div>
  );
}
