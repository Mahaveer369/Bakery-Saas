import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Printer, QrCode } from 'lucide-react';
import { describePromoScope, SHOP_INFO } from '../lib/pricing';
import { PRIMARY_ORIGIN } from '../lib/seoSchema';
import type { PromoRule } from '../lib/types';

interface QrPosterPanelProps {
  promoCodes: PromoRule[];
  defaultQrPromoCode: string;
  onDefaultQrPromoCodeChange: (code: string) => void;
}

export function QrPosterPanel({
  promoCodes,
  defaultQrPromoCode,
  onDefaultQrPromoCodeChange,
}: QrPosterPanelProps) {
  const activePromos = promoCodes.filter((p) => p.active !== false);
  const selectedPromo =
    activePromos.find((p) => p.code === defaultQrPromoCode) ??
    activePromos[0] ??
    null;

  const targetUrl = selectedPromo
    ? `${PRIMARY_ORIGIN}/?offer=${encodeURIComponent(selectedPromo.code)}`
    : `${PRIMARY_ORIGIN}/`;

  const [dataUrl, setDataUrl] = useState<string>('');
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      QRCode.toDataURL(targetUrl, {
        width: 640,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#3B1F27', light: '#FFFFFF' },
      }),
      QRCode.toString(targetUrl, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#3B1F27', light: '#FFFFFF' },
      }),
    ])
      .then(([png, svg]) => {
        if (!cancelled) {
          setDataUrl(png);
          setSvgMarkup(svg);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDataUrl('');
          setSvgMarkup('');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [targetUrl]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard rejection in restricted contexts
    }
  };

  const handleDownloadPng = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `gurukrupa-qr-${selectedPromo?.code ?? 'menu'}.png`;
    link.click();
  };

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gurukrupa-qr-${selectedPromo?.code ?? 'menu'}.svg`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePrintPoster = () => {
    document.body.dataset.printMode = 'qr';
    const cleanup = () => {
      delete document.body.dataset.printMode;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 3000);
  };

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#3B1F27]/10 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#3B1F27]">
            <QrCode className="h-5 w-5 text-[#D44A74]" aria-hidden="true" />
            Shop QR Code &amp; Offer Poster
          </h2>
          <p className="mt-1 text-xs text-[#6E4A55]">
            Put this at the counter or on cake boxes. Scanning opens the website and applies the offer automatically.
          </p>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="qr-offer-select" className="text-[11px] font-bold text-[#3B1F27]">
            Offer attached to QR
          </label>
          <select
            id="qr-offer-select"
            value={selectedPromo?.code ?? ''}
            onChange={(e) => onDefaultQrPromoCodeChange(e.target.value)}
            className="h-9 rounded-full bg-[#FFF5F8] px-3.5 text-xs font-semibold text-[#3B1F27] ring-1 ring-[#3B1F27]/15 focus:outline-none focus:ring-2 focus:ring-[#D44A74]"
          >
            {activePromos.length === 0 ? (
              <option value="">No active offers (opens menu)</option>
            ) : (
              activePromos.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code} — {p.type === 'PERCENT' ? `${p.value}% off` : `₹${Math.round(p.value / 100)} off`}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12 md:items-center">
        {/* Printable Poster Preview */}
        <div className="md:col-span-6">
          <div className="qr-print-area mx-auto max-w-sm rounded-3xl bg-[#FFF5F8] p-6 text-center ring-2 ring-[#D44A74]/35">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#B5355D]">
              {SHOP_INFO.name}
            </p>
            <h3 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#3B1F27]">
              {selectedPromo
                ? selectedPromo.type === 'PERCENT'
                  ? `Scan & Save ${selectedPromo.value}%`
                  : `Scan & Save ₹${Math.round(selectedPromo.value / 100)}`
                : 'Scan for Fresh Menu'}
            </h3>
            {selectedPromo && (
              <p className="mt-1 text-xs font-semibold text-[#6E4A55]">
                {describePromoScope(selectedPromo)}
              </p>
            )}

            <div className="mx-auto mt-4 flex h-[212px] w-[212px] items-center justify-center rounded-2xl bg-white p-3 shadow-sm ring-1 ring-[#3B1F27]/10">
              {dataUrl ? (
                <img
                  src={dataUrl}
                  alt={`QR code for ${targetUrl}`}
                  className="h-full w-full object-contain"
                />
              ) : (
                <span className="text-xs text-[#6E4A55]">Generating QR...</span>
              )}
            </div>

            {selectedPromo && (
              <div className="mt-3.5 inline-flex items-center rounded-full bg-[#D44A74] px-4 py-1 text-xs font-bold tracking-wider text-white">
                CODE: {selectedPromo.code}
              </div>
            )}

            <p className="mt-3 text-[11px] font-medium text-[#6E4A55]">
              {SHOP_INFO.shortLocation} · {SHOP_INFO.phone}
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-[#3B1F27]">
              gurukrupabakery.in
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-3 md:col-span-6">
          <div className="rounded-2xl bg-[#FFF5F8] p-4 text-xs text-[#3B1F27] ring-1 ring-[#F7B7C9]">
            <p className="font-bold">QR Destination Link</p>
            <p className="mt-1 break-all font-mono text-[11px] text-[#B5355D]">{targetUrl}</p>
            {selectedPromo && (
              <p className="mt-2 text-[#6E4A55]">
                Save store settings after changing the attached offer so it persists.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={handlePrintPoster}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#D44A74] px-4 text-xs font-bold text-white hover:bg-[#B5355D] cursor-pointer"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print Counter Poster
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!dataUrl}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#3B1F27] px-4 text-xs font-bold text-white hover:bg-[#522C37] disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download PNG
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              disabled={!svgMarkup}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-white px-4 text-xs font-semibold text-[#3B1F27] ring-1 ring-[#3B1F27]/15 hover:bg-[#FDE9EE] disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download SVG
            </button>
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-white px-4 text-xs font-semibold text-[#3B1F27] ring-1 ring-[#3B1F27]/15 hover:bg-[#FDE9EE] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#1F7A3E]" aria-hidden="true" />
                  <span>Link copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy QR link</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
