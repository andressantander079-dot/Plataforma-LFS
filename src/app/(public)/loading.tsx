export default function PublicLoading() {
  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col gap-6 animate-pulse">
      <div className="rounded-3xl bg-gradient-to-br from-[#1A2A44]/90 to-[#13213A] h-48 sm:h-60 w-full border border-white/10 p-6 flex flex-col justify-end gap-3">
        <div className="h-3 w-36 rounded-full bg-[#F97316]/40" />
        <div className="h-8 w-72 max-w-full rounded-xl bg-white/15" />
        <div className="h-4 w-96 max-w-full rounded-lg bg-white/10" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-36 rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between"
          >
            <div className="h-3 w-24 rounded-full bg-slate-200" />
            <div className="h-6 w-full rounded-xl bg-slate-100" />
            <div className="h-3 w-32 rounded-full bg-orange-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
