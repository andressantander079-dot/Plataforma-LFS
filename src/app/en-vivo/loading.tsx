export default function EnVivoLoading() {
  return (
    <div className="min-h-screen bg-[#0d1526] text-white px-4 py-8">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_260px] gap-5 animate-pulse">
        <div className="hidden lg:block h-96 rounded-3xl bg-white/[0.04] border border-white/10" />
        <div className="flex flex-col gap-4">
          <div className="h-44 rounded-3xl bg-[#1A2A44]/70 border border-white/10" />
          <div className="h-72 rounded-3xl bg-white/[0.04] border border-white/10" />
        </div>
        <div className="hidden lg:block h-96 rounded-3xl bg-white/[0.04] border border-white/10" />
      </div>
    </div>
  );
}
