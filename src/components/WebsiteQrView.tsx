import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ArrowLeft, Check, Copy, Download, ExternalLink, Printer } from 'lucide-react';
import '../qr.css';
import { describePromoScope, SHOP_INFO } from '../lib/pricing';
import { PRIMARY_ORIGIN } from '../lib/seoSchema';
import type { StoreConfig } from '../lib/types';

interface WebsiteQrViewProps {
  storeConfig: StoreConfig;
  onBackToMenu: () => void;
}

type QrMode = 'direct' | 'offer';

export function WebsiteQrView({ storeConfig, onBackToMenu }: WebsiteQrViewProps) {
  const activeOffer =
    storeConfig.promoCodes.find(
      (p) => p.active !== false && p.code === storeConfig.defaultQrPromoCode
    ) ??
    storeConfig.promoCodes.find((p) => p.active !== false) ??
    null;

  const [mode, setMode] = useState<QrMode>(activeOffer ? 'offer' : 'direct');
  const [dataUrl, setDataUrl] = useState<string>('');
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const effectiveMode: QrMode = mode === 'offer' && activeOffer ? 'offer' : 'direct';
  const targetUrl =
    effectiveMode === 'offer' && activeOffer
      ? `${PRIMARY_ORIGIN}/?offer=${encodeURIComponent(activeOffer.code)}`
      : `${PRIMARY_ORIGIN}/`;

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      QRCode.toDataURL(targetUrl, {
        width: 1024,
        margin: 3,
        errorCorrectionLevel: 'H',
        color: { dark: '#3B1522', light: '#FFFFFF' },
      }),
      QRCode.toString(targetUrl, {
        type: 'svg',
        margin: 3,
        errorCorrectionLevel: 'H',
        color: { dark: '#3B1522', light: '#FFFFFF' },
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

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadPng = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download =
      effectiveMode === 'offer' && activeOffer
        ? `gurukrupa-bakery-qr-${activeOffer.code}.png`
        : 'gurukrupa-bakery-website-qr.png';
    link.click();
  };

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      effectiveMode === 'offer' && activeOffer
        ? `gurukrupa-bakery-qr-${activeOffer.code}.svg`
        : 'gurukrupa-bakery-website-qr.svg';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePrint = () => {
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
    <section className="strawberry-hero-bg min-h-[calc(100svh-72px)] py-10 sm:py-16">
      <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6">
        <button
          type="button"
          onClick={onBackToMenu}
          className="no-print inline-flex items-center gap-1.5 text-sm font-semibold text-[#3B1522] hover:text-[#B43662] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to menu
        </button>

        <div className="mt-6 grid grid-cols-1 items-center gap-8 md:grid-cols-12">
          {/* Printable QR Poster Card */}
          <div className="md:col-span-6">
            <div className="qr-print-area mx-auto max-w-sm rounded-[32px] bg-white p-7 text-center shadow-[0_24px_60px_rgba(74,28,42,0.16)] ring-1 ring-[#F7B7C9]">
              <p className="text-xs font-extrabold tracking-[0.14em] uppercase text-[#B43662]">
                {SHOP_INFO.name}
              </p>
              <h1 className="mt-1.5 text-[28px] font-extrabold leading-tight tracking-tight text-[#3B1522]">
                {effectiveMode === 'offer' && activeOffer
                  ? activeOffer.type === 'PERCENT'
                    ? `Scan & Save ${activeOffer.value}%`
                    : `Scan & Save ₹${Math.round(activeOffer.value / 100)}`
                  : 'Scan for Our Menu'}
              </h1>
              <p className="mt-1 text-xs font-medium text-[#663E4B]">
                {effectiveMode === 'offer' && activeOffer
                  ? `${describePromoScope(activeOffer)} · Applied automatically`
                  : 'Fresh cool cakes, puffs & biscuits in Chirala'}
              </p>

              <div className="mx-auto mt-5 flex h-[232px] w-[232px] items-center justify-center rounded-2xl bg-[#FFF6F9] p-3 ring-1 ring-[#3B1522]/10">
                {dataUrl ? (
                  <img
                    src={dataUrl}
                    alt={`QR code linking to ${targetUrl}`}
                    className="h-full w-full object-contain rounded-lg"
                  />
                ) : (
                  <span className="text-xs text-[#663E4B]">Generating QR…</span>
                )}
              </div>

              {effectiveMode === 'offer' && activeOffer && (
                <div className="mt-4 inline-flex items-center rounded-full bg-[#4A1C2A] px-4 py-1 text-xs font-bold tracking-wider text-white">
                  CODE: {activeOffer.code}
                </div>
              )}

              <p className="mt-4 text-sm font-bold text-[#3B1522]">gurukrupabakery.in</p>
              <p className="mt-0.5 text-[11px] text-[#663E4B]">
                {SHOP_INFO.shortLocation} · {SHOP_INFO.phone}
              </p>
            </div>
          </div>

          {/* Controls */}
          <div className="no-print md:col-span-6 space-y-5">
            <div>
              <h2 className="text-3xl font-extrabold tracking-tight text-[#3B1522] sm:text-4xl">
                Scan to visit our <span className="text-[#B43662]">website.</span>
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[#663E4B] sm:text-base">
                Print this QR for the bakery counter, cake boxes, or bill slips. Any phone camera
                opens <strong>gurukrupabakery.in</strong> straight away.
              </p>
            </div>

            {activeOffer && (
              <div
                className="inline-flex rounded-full bg-white p-1 shadow-sm ring-1 ring-[#3B1522]/10"
                role="group"
                aria-label="Choose QR link destination"
              >
                <button
                  type="button"
                  onClick={() => setMode('direct')}
                  className={`min-h-[38px] rounded-full px-4 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    effectiveMode === 'direct'
                      ? 'bg-[#4A1C2A] text-white'
                      : 'text-[#3B1522] hover:bg-[#FFF5F8]'
                  }`}
                >
                  Direct Website
                </button>
                <button
                  type="button"
                  onClick={() => setMode('offer')}
                  className={`min-h-[38px] rounded-full px-4 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    effectiveMode === 'offer'
                      ? 'bg-[#4A1C2A] text-white'
                      : 'text-[#3B1522] hover:bg-[#FFF5F8]'
                  }`}
                >
                  With {activeOffer.code} Offer
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-white/90 p-4 ring-1 ring-[#3B1522]/10">
              <p className="text-xs font-bold text-[#3B1522]">Routes customers to</p>
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-1.5 break-all font-mono text-xs font-semibold text-[#B43662] hover:underline"
              >
                <span>{targetUrl}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#4A1C2A] px-5 text-sm font-bold text-white shadow-sm hover:bg-[#3B1522] cursor-pointer"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print Poster
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={!dataUrl}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#B43662] px-5 text-sm font-bold text-white hover:bg-[#962A50] disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Save PNG
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                disabled={!svgMarkup}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-white px-4 text-xs font-bold text-[#3B1522] ring-1 ring-[#3B1522]/15 hover:bg-[#FDE9EE] disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Save SVG
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-white px-4 text-xs font-bold text-[#3B1522] ring-1 ring-[#3B1522]/15 hover:bg-[#FDE9EE] cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#1F7A3E]" aria-hidden="true" />
                    Copied link
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy link
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
