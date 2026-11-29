import { useEffect, useRef, useState, type FormEvent } from "react";
import { charByKey, img, setByKey, STATS, weaponByKey } from "../data";
import { useI18n } from "../i18n";
import { convertShowcase } from "../showcase";
import { fetchShowcase, ShowcaseApiError } from "../showcaseApi";
import { importShowcaseTeam, type CharConfig, type State } from "../state";

interface Props {
  endpoint: string | null;
  team: State["team"];
  onApply: (builds: CharConfig[]) => void;
  onClose: () => void;
}

export default function ShowcaseImport({ endpoint, team, onApply, onClose }: Props) {
  const { t, name } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController>();
  const [uid, setUid] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<ReturnType<typeof convertShowcase>>();
  const [selected, setSelected] = useState<string[]>([]);
  const builds = result?.builds.filter((b) => selected.includes(b.key)) ?? [];
  const fits = importShowcaseTeam(team, builds) !== null;

  useEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
    return () => { pending.current?.abort(); };
  }, []);

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!endpoint || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setError(undefined);
    setResult(undefined);
    setSelected([]);
    setLoading(true);
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const avatars = await fetchShowcase(endpoint, uid.trim(), controller.signal);
      if (!controller.signal.aborted) {
        if (avatars.length) setResult(convertShowcase(avatars));
        else setError("empty");
      }
    } catch (err) {
      if (dialog.current?.open) setError(err instanceof ShowcaseApiError ? err.code : "upstream");
    } finally {
      window.clearTimeout(timeout);
      if (pending.current === controller) pending.current = undefined;
      if (dialog.current?.open) setLoading(false);
    }
  }

  return (
    <dialog ref={dialog} className="showcase-dialog" aria-labelledby="showcase-title" onClose={onClose}>
      <div className="section-head">
        <h2 id="showcase-title">{t("showcase.open")}</h2>
        <span className="spacer" />
        <button type="button" onClick={() => dialog.current?.close()}>{t("close")}</button>
      </div>
      {!endpoint ? <p>{t("showcase.disabled")}</p> : <>
        <p id="showcase-hint" className="muted">{t("showcase.hint")}</p>
        <form className="section-head" onSubmit={lookup}>
          <label htmlFor="showcase-uid">UID</label>
          <input id="showcase-uid" aria-describedby="showcase-hint" inputMode="numeric" autoComplete="off" maxLength={24} value={uid} disabled={loading} onChange={(event) => {
            setUid(event.target.value); setResult(undefined); setSelected([]); setError(undefined);
          }} />
          <button disabled={loading || !uid.trim()}>{t("showcase.lookup")}</button>
        </form>
        {loading && <p role="status">{t("showcase.loading")}</p>}
        {error && <p role="alert">{t(`showcase.error.${error}`)}</p>}
        {result && <>
          <div className="showcase-results">
            {result.builds.map((build) => {
              const key = build.key;
              const weapon = weaponByKey.get(build.weapon.key)!;
              const activeSets = build.sets.map((set) => `${name(setByKey.get(set.key)!)} ×${set.count}`).join(" · ");
              const stats = STATS.filter((stat) => build.stats[stat.key]).map((stat) => `${t(`short.${stat.key}`)} ${build.stats[stat.key]}${stat.pct ? "%" : ""}`).join(" · ");
              return <label className="showcase-result" key={key}>
                <input type="checkbox" checked={selected.includes(key)} onChange={(event) => {
                  const checked = event.target.checked;
                  setSelected((prev) => checked ? [...prev, key] : prev.filter((value) => value !== key));
                }} />
                <img src={img.char(key)} alt="" width="42" height="42" />
                <span>
                  <strong>{name(charByKey.get(key)!)}</strong>{` · C${build.cons} · ${t("level")} ${build.level}/${build.maxLevel} · ${build.talents.join("/")}`}<br />
                  {`${name(weapon)} · R${build.weapon.refine} · ${build.weapon.level}/${build.weapon.maxLevel}`}
                  {activeSets && <><br />{activeSets}</>}
                  {stats && <><br /><small className="muted">{stats}</small></>}
                  <br /><small>{t(team.some((char) => char?.key === key) ? "showcase.update" : "showcase.add")}</small>
                </span>
              </label>;
            })}
          </div>
          {result.issues.length > 0 && <ul>{result.issues.map((issue, i) => <li key={i}>{t("showcase.skipped", {
            name: issue.key ? name(charByKey.get(issue.key)!) : issue.avatarId ?? t("showcase.unknown"),
            reason: t(`showcase.reason.${issue.code}`),
          })}</li>)}</ul>}
          {!fits && <p role="alert">{t("showcase.full")}</p>}
          <button className="primary" disabled={!builds.length || !fits} onClick={() => {
            onApply(builds); dialog.current?.close();
          }}>{t("showcase.apply")}</button>
        </>}
      </>}
    </dialog>
  );
}
