import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PageSizeOption, getTotalPages } from '../utils/salesHelpers';

interface TablePaginationProps {
  totalItems: number;
  currentPage: number;
  itemsPerPage: PageSizeOption;
  onPageChange: (page: number) => void;
  onItemsPerPageChange: (value: PageSizeOption) => void;
  pageSizeOptions?: ReadonlyArray<PageSizeOption>;
  compact?: boolean;
  itemLabel?: string;
}

const getVisiblePageNumbers = (safePage: number, totalPages: number): number[] => {
  const count = Math.min(5, totalPages);
  let start = 1;
  if (totalPages > 5) {
    if (safePage >= totalPages - 2) {
      start = totalPages - 4;
    } else if (safePage > 3) {
      start = safePage - 2;
    }
  }
  return Array.from({ length: count }, (_, i) => start + i);
};

const TablePagination: React.FC<TablePaginationProps> = ({
  totalItems,
  currentPage,
  itemsPerPage,
  onPageChange,
  onItemsPerPageChange,
  pageSizeOptions = ['all', 10, 20, 50],
  compact = false,
  itemLabel = 'records',
}) => {
  const totalPages = getTotalPages(totalItems, itemsPerPage);
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startRow = itemsPerPage === 'all' ? 1 : (safePage - 1) * itemsPerPage + 1;
  const endRow = itemsPerPage === 'all' ? totalItems : Math.min(safePage * itemsPerPage, totalItems);
  const pageNumbers = getVisiblePageNumbers(safePage, totalPages);

  const summaryText =
    totalItems === 0
      ? `0 ${itemLabel}`
      : itemsPerPage === 'all'
        ? `Showing all ${totalItems} ${totalItems === 1 ? itemLabel.replace(/s$/, '') : itemLabel}`
        : `Showing ${startRow}–${endRow} of ${totalItems}`;

  return (
    <div
      className={`${
        compact ? 'px-4 py-3' : 'px-5 py-4'
      } bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
          Show:
        </span>
        <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 shadow-sm">
          {pageSizeOptions.map(value => (
            <button
              key={String(value)}
              type="button"
              onClick={() => {
                onItemsPerPageChange(value);
                onPageChange(1);
              }}
              className={`px-2.5 py-1 text-[10px] font-bold rounded-md transition-all tabular-nums ${
                itemsPerPage === value
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-50'
              }`}
            >
              {value === 'all' ? 'All' : value}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500 font-medium pl-1 tabular-nums">
          {summaryText}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1 tabular-nums">
          Page {safePage} of {totalPages}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            aria-label="Previous page"
            className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <div className="flex items-center gap-1">
            {pageNumbers.map(pageNum => (
              <button
                key={pageNum}
                type="button"
                onClick={() => onPageChange(pageNum)}
                className={`w-7 h-7 flex items-center justify-center rounded-lg border text-xs font-bold transition-all tabular-nums ${
                  safePage === pageNum
                    ? 'bg-primary border-primary text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-primary'
                }`}
              >
                {pageNum}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            aria-label="Next page"
            className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default TablePagination;
