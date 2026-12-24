import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { loadStored, saveStored } from '../../lib/storage';

interface CalendarEvent {
  id: string;
  dateKey: string; // YYYY-MM-DD
  title: string;
  time: string;
}

const STORAGE_KEY = 'calendar_events';

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const CalendarApp: React.FC = () => {
  const today = useMemo(() => new Date(), []);
  const todayKey = toDateKey(today);

  const [viewDate, setViewDate] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedKey, setSelectedKey] = useState(todayKey);
  const [events, setEvents] = useState<CalendarEvent[]>(() => loadStored<CalendarEvent[]>(STORAGE_KEY, []));
  const [draftTitle, setDraftTitle] = useState('');
  const [draftTime, setDraftTime] = useState('09:00');

  const persist = (next: CalendarEvent[]) => {
    setEvents(next);
    saveStored(STORAGE_KEY, next);
  };

  const monthData = useMemo(() => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const label = viewDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    const cells: Array<{ day: number | null; key: string }> = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push({ day: null, key: `empty-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mStr = String(month + 1).padStart(2, '0');
      const dStr = String(d).padStart(2, '0');
      cells.push({ day: d, key: `${year}-${mStr}-${dStr}` });
    }
    return { label, cells };
  }, [viewDate]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    for (const ev of events) {
      if (!map[ev.dateKey]) map[ev.dateKey] = [];
      map[ev.dateKey].push(ev);
    }
    return map;
  }, [events]);

  const selectedEvents = useMemo(
    () => (eventsByDate[selectedKey] || []).slice().sort((a, b) => a.time.localeCompare(b.time)),
    [eventsByDate, selectedKey]
  );

  const addEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const title = draftTitle.trim();
    if (!title) return;
    const next: CalendarEvent[] = [
      ...events,
      {
        id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dateKey: selectedKey,
        title,
        time: draftTime || '09:00',
      },
    ];
    persist(next);
    setDraftTitle('');
  };

  const deleteEvent = (id: string) => {
    persist(events.filter((ev) => ev.id !== id));
  };

  const shiftMonth = (delta: number) => {
    setViewDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const goToday = () => {
    setViewDate(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedKey(todayKey);
  };

  return (
    <div className="flex h-full w-full flex-col bg-white/20 text-slate-900 sm:flex-row dark:bg-[#080b1c]/20 dark:text-slate-100">
      {/* Main Monthly Grid */}
      <div className="flex min-w-0 flex-1 flex-col p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold capitalize">{monthData.label}</h2>
            <button
              type="button"
              onClick={goToday}
              className="rounded-lg border border-white/30 bg-white/30 px-2.5 py-1 text-[0.6875rem] font-medium hover:bg-white/50 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/20"
            >
              Hari ini
            </button>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Bulan sebelumnya"
              onClick={() => shiftMonth(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/35 dark:hover:bg-white/12"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Bulan berikutnya"
              onClick={() => shiftMonth(1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/35 dark:hover:bg-white/12"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 pb-2 text-center text-[0.6875rem] font-semibold text-slate-500 dark:text-slate-400">
          {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>

        <div className="grid flex-1 grid-cols-7 gap-1">
          {monthData.cells.map((cell) => {
            if (!cell.day) return <div key={cell.key} />;
            const isToday = cell.key === todayKey;
            const isSelected = cell.key === selectedKey;
            const count = eventsByDate[cell.key]?.length || 0;
            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => setSelectedKey(cell.key)}
                className={`hd-press-glow flex flex-col items-center justify-center gap-1 rounded-xl border text-xs font-medium transition-all ${
                  isSelected
                    ? 'border-sky-300/70 bg-gradient-to-br from-[#1677ff] to-[#38bdf8] text-white shadow-[0_4px_14px_rgba(22,119,255,0.3)]'
                    : isToday
                    ? 'border-sky-400/50 bg-sky-500/20 text-sky-900 dark:text-sky-200'
                    : 'border-white/20 bg-white/20 hover:bg-white/40 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/12'
                }`}
              >
                <span className="font-mono-tabular">{cell.day}</span>
                {count > 0 && (
                  <span className="flex gap-0.5">
                    {Array.from({ length: Math.min(3, count) }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-1 w-1 rounded-full ${isSelected ? 'bg-white' : 'bg-sky-500 dark:bg-sky-300'}`}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Agenda Sidebar */}
      <aside className="flex w-full shrink-0 flex-col border-t border-white/25 bg-white/20 p-4 sm:w-64 sm:border-t-0 sm:border-l dark:border-white/12 dark:bg-[#080b1c]/28">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Agenda</div>
        <div className="font-mono-tabular mt-0.5 text-sm font-semibold">{selectedKey}</div>

        <form onSubmit={addEvent} className="mt-3 space-y-2">
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="Tambah jadwal..."
            className="w-full rounded-xl border border-white/30 bg-white/35 px-3 py-1.5 text-xs outline-none placeholder:text-slate-500 focus:border-sky-400 dark:border-white/15 dark:bg-white/10 dark:placeholder:text-slate-400"
          />
          <div className="flex gap-2">
            <input
              type="time"
              value={draftTime}
              onChange={(e) => setDraftTime(e.target.value)}
              className="font-mono-tabular rounded-xl border border-white/30 bg-white/35 px-2.5 py-1.5 text-xs outline-none focus:border-sky-400 dark:border-white/15 dark:bg-white/10"
            />
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Simpan
            </button>
          </div>
        </form>

        <div className="artdesk-scroll mt-4 flex-1 space-y-2 overflow-y-auto pr-0.5">
          {selectedEvents.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada jadwal pada tanggal ini.
            </p>
          ) : (
            selectedEvents.map((ev) => (
              <div
                key={ev.id}
                className="hd-settings-card flex items-start justify-between gap-2 p-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-mono-tabular text-[0.625rem] font-semibold text-sky-600 dark:text-sky-300">
                    {ev.time}
                  </div>
                  <div className="mt-0.5 truncate font-medium">{ev.title}</div>
                </div>
                <button
                  type="button"
                  aria-label="Hapus jadwal"
                  onClick={() => deleteEvent(ev.id)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};
