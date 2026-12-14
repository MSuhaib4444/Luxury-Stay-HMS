import { useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Columns3 } from 'lucide-react';
import { cn } from '../utils/cn.js';
import { Button } from './Button.jsx';
import { EmptyState, Skeleton } from './Feedback.jsx';

export function DataTable({
  columns = [],
  data = [],
  keyField = 'id',
  loading = false,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your search or filters.',
  sortBy,
  sortDir = 'asc',
  onSortChange,
  page = 1,
  totalPages = 1,
  total = 0,
  onPageChange,
  searchSlot,
  filtersSlot,
  renderRowActions,
  className,
}) {
  const [hiddenCols, setHiddenCols] = useState(() => new Set());
  const [colMenuOpen, setColMenuOpen] = useState(false);

  const visibleColumns = columns.filter((col) => !hiddenCols.has(col.key));

  const toggleColumn = (key) => {
    setHiddenCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else if (visibleColumns.length > 1) {
        next.add(key);
      }
      return next;
    });
  };

  const handleSort = (col) => {
    if (!col.sortable || !onSortChange) return;
    const nextDir = sortBy === col.key && sortDir === 'asc' ? 'desc' : 'asc';
    onSortChange(col.key, nextDir);
  };

  return (
    <div
      className={cn(
        'rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-soft)]',
        className
      )}
    >
      {(searchSlot || filtersSlot || columns.length > 1) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            {searchSlot}
            {filtersSlot}
          </div>

          <div className="relative">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Columns3 className="h-3.5 w-3.5" strokeWidth={1.5} />}
              onClick={() => setColMenuOpen((o) => !o)}
              aria-expanded={colMenuOpen}
            >
              Columns
            </Button>
            {colMenuOpen && (
              <div className="absolute right-0 z-30 mt-1.5 w-48 rounded-[var(--radius-card)] border border-line bg-white p-2 shadow-[var(--shadow-soft)]">
                {columns.map((col) => (
                  <label
                    key={col.key}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-ink hover:bg-sand/60"
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenCols.has(col.key)}
                      onChange={() => toggleColumn(col.key)}
                      className="h-3.5 w-3.5 accent-gold"
                    />
                    <span>{col.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3 p-4" data-testid="datatable-loading">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-11 w-full" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <div className="p-4" data-testid="datatable-empty">
          <EmptyState title={emptyTitle} description={emptyDescription} />
        </div>
      ) : (
        <>
          <div className="hidden max-h-[540px] overflow-auto md:block">
            <table className="w-full border-collapse text-left text-[15px]">
              <thead className="sticky top-0 z-10 border-b border-line bg-sand/70 text-xs font-semibold uppercase tracking-wider text-muted">
                <tr>
                  {visibleColumns.map((col) => (
                    <th
                      key={col.key}
                      className={cn('px-4 py-3', col.align === 'right' && 'text-right')}
                    >
                      {col.sortable ? (
                        <button
                          type="button"
                          onClick={() => handleSort(col)}
                          className="inline-flex items-center gap-1 text-left hover:text-ink"
                        >
                          <span>{col.label}</span>
                          {sortBy === col.key ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                            )
                          ) : (
                            <ArrowUpDown className="h-3.5 w-3.5 opacity-50" strokeWidth={1.5} />
                          )}
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  ))}
                  {renderRowActions && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.map((row, rowIdx) => (
                  <tr key={row[keyField] ?? rowIdx} className="transition-colors hover:bg-ivory/70">
                    {visibleColumns.map((col) => (
                      <td
                        key={col.key}
                        className={cn(
                          'px-4 py-3 text-ink',
                          col.numeric && 'tabular-nums',
                          col.align === 'right' && 'text-right'
                        )}
                      >
                        {col.render ? col.render(row) : row[col.key]}
                      </td>
                    ))}
                    {renderRowActions && (
                      <td className="px-4 py-3 text-right">{renderRowActions(row)}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-line md:hidden">
            {data.map((row, rowIdx) => (
              <div key={row[keyField] ?? rowIdx} className="space-y-2 p-4">
                {visibleColumns.map((col) => (
                  <div key={col.key} className="flex items-start justify-between gap-4 text-sm">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted">
                      {col.label}
                    </span>
                    <span className={cn('text-right text-ink', col.numeric && 'tabular-nums')}>
                      {col.render ? col.render(row) : row[col.key]}
                    </span>
                  </div>
                ))}
                {renderRowActions && <div className="pt-2 text-right">{renderRowActions(row)}</div>}
              </div>
            ))}
          </div>
        </>
      )}

      {onPageChange && totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
          <span className="tabular-nums">
            Page {page} of {totalPages} {total ? `(${total} total)` : ''}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
