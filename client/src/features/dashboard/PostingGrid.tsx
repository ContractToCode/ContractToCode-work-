import { useLayoutEffect, useRef } from 'react';
import type { SectionId } from '@hub/shared/roles.ts';
import type { GridCell, PostingGrid as Grid } from '@hub/shared/types.ts';
import { dayOfMonth, formatDay } from '../../lib/format.ts';

const filled: Record<SectionId, string> = {
  founders: 'bg-founders',
  bde: 'bg-bde',
  developers: 'bg-developers',
};

const cellText: Record<GridCell, string> = {
  posted: 'posted',
  blocker: 'posted with a blocker',
  none: 'not posted',
  before: 'not in the team yet',
};

/** "Priya Nair" → "Priya N." as in the screens. */
const shortName = (name: string) => {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : (first ?? name);
};

function Dot({ cell, section }: { cell: GridCell; section: SectionId }) {
  if (cell === 'before') return <span className="mx-auto block size-2.5 sm:size-3" />;
  // Not posted = hollow ring, so the meaning doesn't rely on colour alone (approved accessibility fix).
  const look =
    cell === 'posted' ? filled[section] : cell === 'blocker' ? 'bg-blocker' : 'border border-[#8E8D93] bg-surface';
  return <span className={['mx-auto block size-2.5 rounded-full sm:size-3', look].join(' ')} />;
}

/** 14-day posting grid (screen 2). A real table: screen readers hear "Priya Nair, Thu 17 Dec: posted". */
export function PostingGrid({ grid, today }: { grid: Grid; today: string }) {
  // When the grid has to scroll (phones), start at the newest day.
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [grid.to]);
  return (
    <div>
      <div
        ref={scroller}
        className="relative -mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0"
        tabIndex={0}
        role="region"
        aria-label="14-day posting grid, scrolls sideways"
      >
        <table className="w-full min-w-[23rem] border-collapse tabular sm:min-w-[30rem] xl:min-w-0">
          <caption className="sr-only">
            Who posted each day from {formatDay(grid.from, 'short')} to {formatDay(grid.to, 'short')}
          </caption>
          <thead>
            <tr className="text-label-md text-on-surface-variant">
              <th scope="col" className="sticky left-0 z-[1] bg-surface py-2 pr-2 text-left font-medium">
                Person
              </th>
              {grid.dates.map((d) => (
                <th
                  key={d}
                  scope="col"
                  className={['w-5 py-2 text-center font-medium sm:w-7 xl:w-6', d === grid.to ? 'font-bold text-on-surface' : ''].join(' ')}
                >
                  <span aria-hidden="true">{dayOfMonth(d)}</span>
                  <span className="sr-only">{formatDay(d, 'short')}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant border-t border-outline-variant">
            {grid.rows.map((row) => (
              <tr key={row.person.id}>
                <th scope="row" className="sticky left-0 z-[1] bg-surface py-2.5 pr-2 text-left text-label-md font-medium whitespace-nowrap text-on-surface">
                  <span aria-hidden="true">{shortName(row.person.name)}</span>
                  <span className="sr-only">{row.person.name}</span>
                </th>
                {row.cells.map((cell, i) => (
                  <td key={grid.dates[i]} className="py-2.5 text-center">
                    <Dot cell={cell} section={row.person.section} />
                    <span className="sr-only">
                      {formatDay(grid.dates[i]!, 'short')}: {cellText[cell]}
                      {grid.dates[i] === today ? ' (today)' : ''}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-gutter-md gap-y-1 text-label-md text-on-surface-variant" aria-label="Legend">
        <li className="flex items-center gap-1.5">
          <span className="flex gap-0.5">
            <span className="size-3 rounded-full bg-founders" />
            <span className="size-3 rounded-full bg-bde" />
            <span className="size-3 rounded-full bg-developers" />
          </span>
          Posted (section colour)
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-full bg-blocker" />
          Posted with a blocker
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-full border border-[#8E8D93]" />
          Not posted
        </li>
      </ul>
    </div>
  );
}
