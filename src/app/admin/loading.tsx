export default function PanelSectionLoading() {
  return (
    <div className="max-w-6xl w-full mx-auto flex flex-col gap-5 animate-pulse">
      <div className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div className="flex flex-col gap-2">
          <div className="h-3 w-32 rounded-full bg-orange-200" />
          <div className="h-7 w-64 max-w-full rounded-xl bg-slate-200" />
        </div>
        <div className="h-10 w-36 rounded-xl bg-slate-200" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 rounded-2xl bg-white border border-slate-200 p-4 flex flex-col justify-between">
            <div className="h-3 w-20 rounded bg-slate-200" />
            <div className="h-6 w-28 rounded bg-slate-100" />
          </div>
        ))}
      </div>

      <div className="h-80 rounded-2xl bg-white border border-slate-200 p-5 flex flex-col gap-3">
        <div className="h-4 w-48 rounded bg-slate-200" />
        <div className="h-12 w-full rounded-xl bg-slate-100" />
        <div className="h-12 w-full rounded-xl bg-slate-100" />
        <div className="h-12 w-full rounded-xl bg-slate-100" />
      </div>
    </div>
  );
}
