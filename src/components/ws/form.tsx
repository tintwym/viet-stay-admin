"use client";

import { useRef, useState, type ReactNode } from "react";
import { ComboInput, Dropdown } from "@/components/ui/dropdown";
import { ArrowLeft, ArrowRight, ExternalLink, FileText, ImagePlus, Plus, Star, Trash2, Upload, X } from "lucide-react";
import { errText, fetchPrivateFile, fmtDate, label, list, num, toDisplay, uploadFile, type Doc, type FileRef } from "@/lib/ws/core";
import { useWs } from "./context";
import { cx, Img, Modal, Spinner } from "./ui";

export type Opt = string | { value: string; label: string };
export const optVal = (o: Opt) => (typeof o === "string" ? o : o.value);
export const optLabel = (o: Opt) => (typeof o === "string" ? label(o) : o.label);
export const opts = (pairs: [string, string][]): Opt[] => pairs.map(([value, l]) => ({ value, label: l }));
export const plain = (xs: string[]): Opt[] => xs.map((x) => ({ value: x, label: x }));

export type Field = {
  key: string;
  label: string;
  type?: "text" | "email" | "tel" | "password" | "url" | "textarea" | "number" | "money" | "date" | "time" | "select" | "combo" | "multi" | "tags" | "lines" | "check" | "image" | "images" | "videos" | "docs" | "rows" | "rating" | "map" | "custom";
  options?: Opt[] | ((v: Doc) => Opt[]);
  required?: boolean;
  requiredIf?: (v: Doc) => boolean;
  wide?: boolean;
  section?: string;
  hint?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  fields?: Field[];
  addLabel?: string;
  show?: (v: Doc) => boolean;
  disabled?: boolean | ((v: Doc) => boolean);
  render?: (v: Doc, set: (patch: Doc) => void) => ReactNode;
  noImport?: boolean;
  module?: string;
};

const optionsOf = (f: Field, v: Doc) => (typeof f.options === "function" ? f.options(v) : f.options ?? []);

export function MoneyInput({ value, onChange, disabled, id, required }: { value: any; onChange: (v: any) => void; disabled?: boolean; id?: string; required?: boolean }) {
  const { cur } = useWs();
  const shown = value === "" || value === null || value === undefined ? "" : String(toDisplay(num(value), cur));
  const [text, setText] = useState<string | null>(null);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs font-semibold text-muted">{cur.code === "USD" ? "$" : cur.code === "VND" ? "₫" : "K"}</span>
      <input
        id={id}
        type="number"
        step="any"
        required={required}
        disabled={disabled}
        className="ws-input pl-7"
        value={text ?? shown}
        onFocus={() => setText(shown)}
        onBlur={() => setText(null)}
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value === "" ? "" : Math.round((Number(e.target.value) / cur.rate) * 100) / 100);
        }}
      />
    </div>
  );
}

function Tags({ value, onChange, suggestions, placeholder, id }: { value: string[]; onChange: (v: string[]) => void; suggestions: string[]; placeholder?: string; id: string }) {
  const [text, setText] = useState("");
  const add = (raw: string) => {
    const next = raw.split(",").map((s) => s.trim()).filter((s) => s && !value.includes(s));
    if (next.length) onChange([...value, ...next]);
    setText("");
  };
  const rest = suggestions.filter((s) => !value.includes(s));
  return (
    <div className="space-y-2">
      <div className="ws-input flex flex-wrap items-center gap-1.5">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-dark">
            {t}
            <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}><X className="size-3" /></button>
          </span>
        ))}
        <input
          id={id}
          className="min-w-32 flex-1 bg-transparent text-[13.5px] outline-none"
          value={text}
          placeholder={placeholder ?? "Type and press Enter"}
          onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setText(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); add(text); }
            if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => text.trim() && add(text)}
        />
      </div>
      {rest.length ? (
        <div className="flex flex-wrap gap-1.5">
          {rest.map((s) => (
            <button type="button" key={s} onClick={() => onChange([...value, s])} className="rounded-md border border-dashed border-[#c5cfc0] px-2 py-0.5 text-xs text-muted hover:border-brand hover:text-brand">+ {s}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Lines({ value, onChange, id, placeholder }: { value: string[]; onChange: (v: string[]) => void; id: string; placeholder?: string }) {
  const [text, setText] = useState(value.join("\n"));
  return <textarea id={id} rows={4} className="ws-input" placeholder={placeholder ?? "One item per line"} value={text} onChange={(e) => { setText(e.target.value); onChange(e.target.value.split("\n").map((s) => s.trim()).filter(Boolean)); }} />;
}

function useUpload(module: string, isPublic: boolean) {
  const { toast } = useWs();
  const [busy, setBusy] = useState(false);
  const upload = async (files: FileList | null) => {
    const out: FileRef[] = [];
    if (!files?.length) return out;
    setBusy(true);
    for (const f of Array.from(files)) {
      try { out.push(await uploadFile(f, module, isPublic)); } catch (e) { toast(`${f.name}: ${errText(e)}`, "error"); }
    }
    setBusy(false);
    return out;
  };
  return { busy, upload };
}

function Images({ value, onChange, module, single }: { value: string[]; onChange: (v: string[]) => void; module: string; single?: boolean }) {
  const { busy, upload } = useUpload(module, true);
  const ref = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const add = (urls: string[]) => urls.length && onChange(single ? [urls[0]] : [...value, ...urls]);
  const move = (i: number, d: number) => {
    const next = [...value];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2.5">
        {value.map((src, i) => (
          <div key={src + i} className="group relative h-24 w-32 overflow-hidden rounded-lg border border-line">
            <Img src={src} className="h-full w-full" />
            {i === 0 && !single ? <span className="absolute top-1 left-1 rounded bg-gold px-1.5 text-[10px] font-bold">Cover</span> : null}
            <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 bg-black/55 p-1 text-white">
              {!single && i > 0 ? <button type="button" aria-label="Move left" onClick={() => move(i, -1)}><ArrowLeft className="size-3.5" /></button> : null}
              <button type="button" aria-label="Remove image" onClick={() => onChange(value.filter((_, n) => n !== i))}><Trash2 className="size-3.5" /></button>
              {!single && i < value.length - 1 ? <button type="button" aria-label="Move right" onClick={() => move(i, 1)}><ArrowRight className="size-3.5" /></button> : null}
            </div>
          </div>
        ))}
        <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="flex h-24 w-32 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-[#c5cfc0] text-xs font-semibold text-muted hover:border-brand hover:text-brand">
          {busy ? <Spinner /> : <ImagePlus className="size-5" />}
          {busy ? "Uploading…" : single && value.length ? "Replace" : "Upload"}
        </button>
        <input ref={ref} type="file" hidden accept="image/jpeg,image/png,image/webp" multiple={!single} onChange={async (e) => { const input = e.target; add((await upload(input.files)).map((f) => f.url)); input.value = ""; }} />
      </div>
      <div className="flex gap-2">
        <input className="ws-input min-h-8 py-1 text-xs" placeholder="Or enter a site image path (/images/…)" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
        <button type="button" className="ws-btn ws-btn-sm" disabled={!/^\/(?!\/)/.test(url.trim())} onClick={() => { add([url.trim()]); setUrl(""); }}>Add</button>
      </div>
    </div>
  );
}

function Videos({ value, onChange, module }: { value: string[]; onChange: (v: string[]) => void; module: string }) {
  const { busy, upload } = useUpload(module, true);
  const [url, setUrl] = useState("");
  return (
    <div className="space-y-2">
      <VideoList urls={value} onRemove={(u) => onChange(value.filter((x) => x !== u))} />
      <div className="flex gap-2">
        <label className="ws-btn">
          {busy ? <Spinner /> : <Upload className="size-4" />} Upload MP4
          <input type="file" hidden accept="video/mp4" onChange={async (e) => { const input = e.target; const f = await upload(input.files); if (f.length) onChange([...value, ...f.map((x) => x.url)]); input.value = ""; }} />
        </label>
        <input className="ws-input" placeholder="Or paste a video link (YouTube, https://…)" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="button" className="ws-btn" disabled={!url.startsWith("https://")} onClick={() => { onChange([...value, url.trim()]); setUrl(""); }}>Add</button>
      </div>
    </div>
  );
}

export function VideoList({ urls, onRemove }: { urls: string[]; onRemove?: (u: string) => void }) {
  if (!urls?.length) return null;
  return (
    <div className="flex flex-wrap gap-3">
      {urls.map((u) => (
        <div key={u} className="relative">
          {u.startsWith("/media/") || /\.mp4($|\?)/.test(u) ? <video src={u} controls className="h-32 w-56 rounded-lg bg-black" /> : <a href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 pr-6 text-sm text-brand underline"><ExternalLink className="size-3.5" />{u.slice(0, 60)}</a>}
          {onRemove ? <button type="button" aria-label="Remove video" onClick={() => onRemove(u)} className="absolute top-1 right-1 rounded-full bg-black/60 p-1 text-white"><X className="size-3" /></button> : null}
        </div>
      ))}
    </div>
  );
}

export function DocList({ docs, onRemove }: { docs: FileRef[]; onRemove?: (d: FileRef) => void }) {
  const { toast } = useWs();
  const open = async (d: FileRef) => {
    const w = window.open("", "_blank");
    try {
      const url = URL.createObjectURL(await fetchPrivateFile(d.id));
      if (w) w.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      w?.close();
      toast(errText(e), "error");
    }
  };
  if (!docs?.length) return <p className="text-sm text-muted">No documents uploaded</p>;
  return (
    <ul className="divide-y divide-line rounded-lg border border-line">
      {docs.map((d) => (
        <li key={d.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
          <FileText className="size-4 shrink-0 text-brand" />
          <button type="button" onClick={() => void open(d)} className="min-w-0 flex-1 truncate text-left font-medium hover:text-brand hover:underline">{d.name}</button>
          <span className="text-xs text-muted">{Math.max(1, Math.round(d.size / 1024))} KB · {fmtDate(d.uploadedAt)}</span>
          {onRemove ? <button type="button" className="ws-icon-btn size-7" aria-label={`Remove ${d.name}`} onClick={() => onRemove(d)}><Trash2 className="size-3.5" /></button> : null}
        </li>
      ))}
    </ul>
  );
}

export function Docs({ value, onChange, module }: { value: FileRef[]; onChange: (v: FileRef[]) => void; module: string }) {
  const { busy, upload } = useUpload(module, false);
  return (
    <div className="space-y-2">
      {value.length ? <DocList docs={value} onRemove={(d) => onChange(value.filter((x) => x.id !== d.id))} /> : null}
      <label className="ws-btn">
        {busy ? <Spinner /> : <Upload className="size-4" />} Upload files
        <input type="file" hidden multiple accept="application/pdf,image/jpeg,image/png,image/webp" onChange={async (e) => { const input = e.target; const f = await upload(input.files); if (f.length) onChange([...value, ...f]); input.value = ""; }} />
      </label>
      <span className="ml-2 text-xs text-muted">PDF or image, up to 10 MB. Private to admins.</span>
    </div>
  );
}

export function MapView({ lat, lng }: { lat: number; lng: number }) {
  const { m } = useWs();
  if (!lat && !lng) return <p className="text-sm text-muted">No location set</p>;
  const google = m.settings.mapProvider === "google";
  const src = google
    ? `https://maps.google.com/maps?q=${lat},${lng}&z=14&output=embed`
    : `https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.02},${lat - 0.01},${lng + 0.02},${lat + 0.01}&layer=mapnik&marker=${lat},${lng}`;
  const link = google ? `https://www.google.com/maps?q=${lat},${lng}` : `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=15/${lat}/${lng}`;
  return (
    <div>
      <iframe title="Map" src={src} loading="lazy" className="h-52 w-full rounded-lg border border-line" />
      <a href={link} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand">Open in maps <ExternalLink className="size-3" /></a>
    </div>
  );
}

function Rows({ f, value, onChange, module }: { f: Field; value: Doc[]; onChange: (v: Doc[]) => void; module: string }) {
  const fields = f.fields ?? [];
  return (
    <div className="space-y-2">
      {value.map((row, i) => (
        <div key={i} className="flex items-start gap-2 rounded-lg border border-line bg-[#fafbf9] p-3">
          <span className="mt-7 w-5 text-xs font-bold text-muted">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <Fields fields={fields} values={row} module={module} prefix={`${f.key}-${i}`} cols={Math.min(3, fields.length)} onChange={(p) => onChange(value.map((r, n) => (n === i ? { ...r, ...p } : r)))} />
          </div>
          <button type="button" className="ws-icon-btn mt-6" aria-label="Remove row" onClick={() => onChange(value.filter((_, n) => n !== i))}><Trash2 className="size-4" /></button>
        </div>
      ))}
      <button type="button" className="ws-btn ws-btn-sm" onClick={() => onChange([...value, {}])}><Plus className="size-3.5" />{f.addLabel ?? "Add"}</button>
    </div>
  );
}

const WIDE = new Set(["textarea", "tags", "lines", "multi", "images", "videos", "docs", "rows", "map", "custom"]);

export function Fields({ fields, values, onChange, module, prefix = "f", cols = 2 }: { fields: Field[]; values: Doc; onChange: (patch: Doc) => void; module: string; prefix?: string; cols?: number }) {
  return (
    <div className="grid gap-x-4 gap-y-3.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
      {fields.filter((f) => !f.show || f.show(values)).map((f) => {
        const id = `${prefix}-${f.key}`;
        const v = values[f.key];
        const set = (x: any) => onChange({ [f.key]: x });
        const disabled = typeof f.disabled === "function" ? f.disabled(values) : f.disabled;
        const type = f.type ?? "text";
        const wide = f.wide ?? WIDE.has(type);
        const req = f.required || !!f.requiredIf?.(values);
        const common = { id, disabled, required: req, className: "ws-input", placeholder: f.placeholder };
        let input: ReactNode;
        switch (type) {
          case "textarea": input = <textarea {...common} rows={f.max ?? 3} value={v ?? ""} onChange={(e) => set(e.target.value)} />; break;
          case "number": input = <input {...common} type="number" min={f.min} max={f.max} step={f.step ?? "any"} value={v ?? ""} onChange={(e) => set(e.target.value === "" ? "" : Number(e.target.value))} />; break;
          case "money": input = <MoneyInput id={id} value={v} onChange={set} disabled={disabled} required={req} />; break;
          case "select": {
            const o = optionsOf(f, values);
            const known = o.some((x) => optVal(x) === v);
            input = (
              <Dropdown {...common} value={v ?? ""} onChange={(e) => set(e.target.value)}>
                {!req || !v ? <option value="">{f.placeholder ?? (req ? "Select…" : "None")}</option> : null}
                {v && !known ? <option value={v}>{v}</option> : null}
                {o.map((x) => <option key={optVal(x)} value={optVal(x)}>{optLabel(x)}</option>)}
              </Dropdown>
            );
            break;
          }
          case "combo":
            input = (<><ComboInput {...common} list={id + "-l"} value={v ?? ""} onChange={(e) => set(e.target.value)} /><datalist id={id + "-l"}>{optionsOf(f, values).map((x) => <option key={optVal(x)} value={optVal(x)} />)}</datalist></>);
            break;
          case "multi": {
            const sel = list<string>(v);
            input = (
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-line p-2.5">
                {optionsOf(f, values).map((x) => {
                  const on = sel.includes(optVal(x));
                  return <button type="button" key={optVal(x)} aria-pressed={on} onClick={() => set(on ? sel.filter((s) => s !== optVal(x)) : [...sel, optVal(x)])} className={cx("rounded-full border px-2.5 py-1 text-xs font-medium", on ? "border-brand bg-brand text-white" : "border-line text-muted hover:border-brand")}>{optLabel(x)}</button>;
                })}
              </div>
            );
            break;
          }
          case "tags": input = <Tags id={id} value={list(v)} onChange={set} suggestions={optionsOf(f, values).map(optVal)} placeholder={f.placeholder} />; break;
          case "lines": input = <Lines id={id} value={list(v)} onChange={set} placeholder={f.placeholder} />; break;
          case "check":
            return (
              <div key={f.key} style={f.wide ? { gridColumn: "1 / -1" } : undefined} className="flex items-end pb-2">
                <label className="flex cursor-pointer items-start gap-2.5 text-[13.5px]">
                  <input id={id} type="checkbox" disabled={disabled} className="mt-0.5 size-4 accent-[#2a6b34]" checked={!!v} onChange={(e) => set(e.target.checked)} />
                  <span><span className="font-medium">{f.label}</span>{f.hint ? <span className="block text-xs text-muted">{f.hint}</span> : null}</span>
                </label>
              </div>
            );
          case "image": input = <Images single value={v ? [v] : []} onChange={(x) => set(x[0] ?? "")} module={module} />; break;
          case "images": input = <Images value={list(v)} onChange={set} module={module} />; break;
          case "videos": input = <Videos value={list(v)} onChange={set} module={module} />; break;
          case "docs": input = <Docs value={list(v)} onChange={set} module={f.module ?? module} />; break;
          case "rows": input = <Rows f={f} value={list(v)} onChange={set} module={module} />; break;
          case "rating":
            input = (
              <div className="flex h-[38px] items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} aria-label={`${f.label} ${n}`} onClick={() => set(v === n && !f.required ? "" : n)}><Star className={cx("size-6", n <= num(v) ? "fill-gold text-gold" : "text-[#cfd6cc]")} /></button>)}
              </div>
            );
            break;
          case "map":
            input = (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-3">
                  <input aria-label="Latitude" placeholder="Latitude" type="number" step="any" min={-90} max={90} className="ws-input" value={values.lat ?? ""} onChange={(e) => onChange({ lat: e.target.value === "" ? "" : Number(e.target.value) })} />
                  <input aria-label="Longitude" placeholder="Longitude" type="number" step="any" min={-180} max={180} className="ws-input" value={values.lng ?? ""} onChange={(e) => onChange({ lng: e.target.value === "" ? "" : Number(e.target.value) })} />
                </div>
                <MapView lat={num(values.lat)} lng={num(values.lng)} />
              </div>
            );
            break;
          case "custom": input = f.render?.(values, onChange); break;
          default: input = <input {...common} type={type} autoComplete={type === "password" ? "new-password" : "off"} value={v ?? ""} onChange={(e) => set(e.target.value)} />;
        }
        return (
          <div key={f.key} className="min-w-0" style={wide ? { gridColumn: "1 / -1" } : undefined}>
            {f.label ? <label htmlFor={id} className="ws-label">{f.label}{req ? <span className="text-red-500"> *</span> : null}</label> : null}
            {input}
            {f.hint ? <p className="mt-1 text-xs text-muted">{f.hint}</p> : null}
          </div>
        );
      })}
    </div>
  );
}

export function FormModal({ title, fields, initial, module, onSubmit, onClose, submit = "Save", width, derive, children }: {
  title: string; fields: Field[]; initial: Doc; module: string; onSubmit: (v: Doc) => Promise<unknown>; onClose: () => void; submit?: string; width?: number;
  derive?: (next: Doc, patch: Doc) => Doc; children?: ReactNode;
}) {
  const [values, setValues] = useState<Doc>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sections: { name: string; fields: Field[] }[] = [];
  for (const f of fields) {
    const name = f.section ?? sections[sections.length - 1]?.name ?? "";
    const s = sections.find((x) => x.name === name);
    if (s) s.fields.push(f); else sections.push({ name, fields: [f] });
  }
  const [tab, setTab] = useState(0);
  const tabbed = sections.length > 2;
  const change = (patch: Doc) => setValues((prev) => { const next = { ...prev, ...patch }; return derive ? derive(next, patch) : next; });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const [i, s] of sections.entries()) {
      const empty = (k: string) => values[k] === "" || values[k] == null || (Array.isArray(values[k]) && !values[k].length);
      const missing = s.fields.find((f) => (f.required || f.requiredIf?.(values)) && (!f.show || f.show(values)) && f.type !== "custom" && (f.type === "map" ? empty("lat") || empty("lng") : empty(f.key)));
      if (missing) { setTab(i); setError(`${missing.label} is required`); return; }
    }
    setBusy(true); setError("");
    try { await onSubmit(values); onClose(); } catch (err) { setError(errText(err)); setBusy(false); }
  };
  const formId = "ws-form-" + title.replace(/\W/g, "");
  return (
    <Modal title={title} onClose={onClose} width={width ?? (fields.length > 8 ? 780 : 560)} footer={<>
      {error ? <p role="alert" className="mr-auto self-center text-sm font-medium text-red-600">{error}</p> : null}
      <button type="button" className="ws-btn" onClick={onClose}>Cancel</button>
      <button type="submit" form={formId} className="ws-btn ws-btn-primary" disabled={busy}>{busy ? <Spinner /> : null}{submit}</button>
    </>}>
      <form id={formId} onSubmit={save} noValidate={tabbed} className="space-y-5">
        {children}
        {tabbed ? (
          <div className="sticky -top-5 z-10 -mx-6 -mt-5 flex flex-wrap gap-1.5 border-b border-line bg-white px-6 py-3">
            {sections.map((s, i) => <button type="button" key={s.name} onClick={() => setTab(i)} className={cx("rounded-full px-3 py-1.5 text-[13px] font-semibold", i === tab ? "bg-brand text-white" : "bg-canvas text-muted hover:text-ink")}>{s.name}</button>)}
          </div>
        ) : null}
        {sections.map((s, i) => (
          <fieldset key={s.name} className={tabbed && i !== tab ? "hidden" : ""}>
            {s.name && !tabbed ? <legend className="mb-3 text-sm font-bold text-brand-dark">{s.name}</legend> : null}
            <Fields fields={s.fields} values={values} onChange={change} module={module} prefix={formId} />
          </fieldset>
        ))}
      </form>
    </Modal>
  );
}
