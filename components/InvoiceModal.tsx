import React from 'react';
import { createPortal } from 'react-dom';
import { X, Printer } from 'lucide-react';
import { Order } from '../types';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { parseOrderTimestampMs } from '../utils/salesHelpers';

interface InvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order | null;
}

const InvoiceModal: React.FC<InvoiceModalProps> = ({ isOpen, onClose, order }) => {
  if (!isOpen || !order) return null;

  const subtotal = order.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const tax = subtotal * 0.12;
  const formattedDate = formatDateTime(parseOrderTimestampMs(order.timestamp));

  return createPortal(
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl animate-scale-up">
        {/* Header Actions */}
        <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50 print:hidden">
          <h2 className="text-lg font-black text-slate-800">Order Settled Successfully</h2>
          <div className="flex gap-2">
            <button
              onClick={() => window.print()}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-xl font-bold hover:bg-primary/90 transition-colors"
            >
              <Printer className="w-4 h-4" />
              Print Receipt
            </button>
            <button
              onClick={onClose}
              aria-label="Close receipt modal"
              className="p-2 hover:bg-slate-200 rounded-xl transition-colors text-slate-500"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Area */}
        <div id="print-mount" className="overflow-y-auto p-8">
          <div className="max-w-md mx-auto print:max-w-none bg-white p-8 border border-slate-100 rounded-2xl print:border-none print:shadow-none shadow-sm print:p-0 print:w-full print:absolute print:left-0 print:top-0">
            {/* Logo and Header */}
            <div className="text-center mb-8">
              <img
                src="https://s13.gifyu.com/images/bqN3M.png"
                alt="MPSU Espresso Logo"
                className="w-16 h-16 mx-auto mb-4 object-contain"
                referrerPolicy="no-referrer"
              />
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">MPSU Espresso</h1>
              <p className="text-sm text-slate-500 mt-1">Bontoc, Mountain Province, 2619</p>
            </div>

            <div className="flex justify-between items-end border-b-2 border-dashed border-slate-200 pb-6 mb-6">
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Receipt No.</p>
                <p className="text-sm font-mono font-bold text-slate-800">
                  #{order.id.slice(0, 8).toUpperCase()}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Date &amp; Time</p>
                <p className="text-sm font-mono font-bold text-slate-800">{formattedDate}</p>
              </div>
            </div>

            {/* Order Details */}
            <div className="mb-6">
              <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-sm">
                <p className="font-bold text-slate-700">
                  Type: <span className="uppercase text-primary">{order.type?.replace('_', ' ') || 'Dine In'}</span>
                </p>
                <p className="font-bold text-slate-700 text-right">
                  Customer: <span className="text-primary">{order.customerName || 'Walk-in'}</span>
                </p>
                {order.tableNumber !== undefined && (
                  <p className="font-bold text-slate-700 col-span-2">
                    Table: <span className="text-primary">Table {order.tableNumber}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Order List */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Order List</p>
                <p className="text-xs font-semibold text-slate-400 tabular-nums">
                  {order.items.reduce((sum, item) => sum + item.quantity, 0)} item(s)
                </p>
              </div>
              <div className="grid grid-cols-12 gap-2 text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 border-b border-slate-100 pb-2">
                <div className="col-span-6">Item</div>
                <div className="col-span-2 text-center">Qty</div>
                <div className="col-span-4 text-right">Amount</div>
              </div>
              {order.items.length > 0 ? (
                <div className="space-y-3">
                  {order.items.map((item, index) => (
                    <div key={`${item.id}-${index}`} className="grid grid-cols-12 gap-2 text-sm items-start">
                      <div className="col-span-6">
                        <p className="font-bold text-slate-800 leading-snug">{item.name}</p>
                        <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {formatCurrency(item.price)} each
                        </p>
                      </div>
                      <div className="col-span-2 text-center text-slate-700 font-semibold tabular-nums">
                        {item.quantity}
                      </div>
                      <div className="col-span-4 text-right font-mono font-semibold text-slate-800 tabular-nums">
                        {formatCurrency(item.price * item.quantity)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic py-2">No items listed on this order.</p>
              )}
            </div>

            {order.notes && (
              <div className="mb-6 bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-left">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Order Notes</p>
                <p className="text-xs text-slate-700 leading-snug break-words">{order.notes}</p>
              </div>
            )}

            {/* Summary */}
            <div className="border-t-2 border-dashed border-slate-200 pt-6 space-y-2">
              <div className="flex justify-between text-sm text-slate-500">
                <span>Subtotal</span>
                <span className="font-mono">{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm text-slate-500">
                <span>VAT (12%)</span>
                <span className="font-mono">{formatCurrency(tax)}</span>
              </div>
              {(order.additionalAmount || 0) > 0 && (
                <div className="flex justify-between text-sm font-medium text-slate-600">
                  <span>Additional Amount</span>
                  <span className="font-mono tabular-nums">+{formatCurrency(order.additionalAmount || 0)}</span>
                </div>
              )}
              {(order.discountAmount || 0) > 0 && (
                <div className="flex justify-between text-sm font-bold text-emerald-700">
                  <span>Discount {order.discountDetails ? `(${order.discountDetails})` : ''}</span>
                  <span className="font-mono">-{formatCurrency(order.discountAmount || 0)}</span>
                </div>
              )}
              <div className="flex justify-between text-xl font-black text-slate-900 pt-4 border-t border-slate-100">
                <span>Total</span>
                <span className="font-mono text-primary tabular-nums">{formatCurrency(order.total)}</span>
              </div>
              {order.amountTendered !== undefined && (
                <>
                  <div className="flex justify-between text-sm text-slate-600 pt-2">
                    <span>Money Received</span>
                    <span className="font-mono font-bold text-slate-800 tabular-nums">
                      {formatCurrency(order.amountTendered)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-emerald-700">
                    <span>Change</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(order.changeAmount ?? Math.max(0, order.amountTendered - order.total))}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Payment Info */}
            <div className="mt-8 bg-slate-50 rounded-xl p-4 text-center">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Payment Method</p>
              <p className="text-sm font-bold text-slate-800 uppercase">{order.paymentMethod.replace('_', ' ')}</p>
              {order.paymentDetails && (
                <p className="text-xs font-mono text-slate-500 mt-1">
                  {order.paymentDetails.cardholderName} • ENDING IN{' '}
                  {order.paymentDetails.accountNumber.slice(-4) || '****'}
                </p>
              )}
            </div>

            {/* Footer */}
            <div className="mt-8 text-center">
              <p className="text-sm font-bold text-slate-600">Thank you for dining with us!</p>
              <p className="text-xs text-slate-400 mt-1">Please come back again.</p>
            </div>

            {/* CSS to fix print styling issues */}
            <style type="text/css">
              {`
                @media print {
                  body * {
                    visibility: hidden;
                  }
                  #print-mount, #print-mount * {
                    visibility: visible;
                  }
                  #print-mount {
                    position: absolute;
                    left: 0;
                    top: 0;
                    width: 100%;
                  }
                  @page { margin: 0; }
                }
              `}
            </style>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default InvoiceModal;
