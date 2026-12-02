import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "react-router-dom";
import { api, rupiah, fmtDate } from "../lib/api";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { toast } from "sonner";
import { ArrowRight, ExternalLink } from "lucide-react";

const compressImage = (file, maxWidth = 1400, quality = 0.8) => {
  return new Promise((resolve) => {
    if (file.type === "application/pdf" || file.size <= 800 * 1024) {
      return resolve(file);
    }

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) return resolve(file);
            const compressedFile = new File(
              [blob],
              file.name.replace(/\.[^/.]+$/, ".jpg"),
              { type: "image/jpeg", lastModified: Date.now() }
            );
            resolve(compressedFile);
          },
          "image/jpeg",
          quality
        );
      };
      img.onerror = () => resolve(file);
    };
    reader.onerror = () => resolve(file);
  });
};

export default function InvoicePage() {
  const { id } = useParams();
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [amountPaid, setAmountPaid] = useState("");
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef(null);

  const loadInvoice = useCallback(async () => {
    try {
      const { data } = await api.get(`/bookings/${id}`);
      setInvoice(data);

      const pkgPrice = parseFloat(data.package_price || 0);

      let extraFeesTotal = 0;
      if (data.additional_fees && Array.isArray(data.additional_fees) && data.additional_fees.length > 0) {
        extraFeesTotal = data.additional_fees.reduce((acc, item) => acc + (parseFloat(item.amount) || 0), 0);
      } else {
        extraFeesTotal = parseFloat(data.extra_time_charge || 0) + parseFloat(data.video_charge || 0);
      }

      const totalKeseluruhan = pkgPrice + extraFeesTotal;
      const calcBalance = Math.max(totalKeseluruhan - parseFloat(data.amount_paid || 0), 0);

      setAmountPaid(calcBalance > 0 ? calcBalance : "");
    } catch {
      toast.error("Invoice tidak ditemukan");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadInvoice();
  }, [loadInvoice]);

  const handleSubmitPelunasan = async (e) => {
    e.preventDefault();
    if (!file) {
      toast.error("Mohon upload bukti transfer pelunasan");
      return;
    }

    const paidVal = parseFloat(amountPaid);
    if (isNaN(paidVal) || paidVal <= 0) {
      toast.error("Nominal pembayaran tidak valid");
      return;
    }

    setSubmitting(true);
    try {
      const fileToUpload = await compressImage(file);

      if (fileToUpload.size > 4 * 1024 * 1024) {
        toast.error("Ukuran file maksimal 4 MB. Silakan upload screenshot/foto yang lebih kecil.");
        setSubmitting(false);
        return;
      }

      const formData = new FormData();
      formData.append("file", fileToUpload);

      const uploadRes = await api.post("/upload/proof", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const proofFileId = uploadRes.data.file_id;

      await api.post(`/bookings/${id}/confirm-payment`, {
        amount_paid: paidVal,
        proof_file_id: proofFileId,
      });

      if (typeof window !== "undefined" && window.gtag) {
        window.gtag("event", "purchase", {
          transaction_id: `pelunasan_${invoice.invoice_number}_${Date.now()}`,
          value: paidVal,
          currency: "IDR",
          items: [
            {
              item_id: invoice.invoice_number,
              item_name: `Pelunasan - ${invoice.package_name || "Paket Foto"}`,
              price: paidVal,
              quantity: 1,
            },
          ],
        });
      }

      toast.success("Konfirmasi pelunasan berhasil dikirim!");
      setFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      loadInvoice();
    } catch (err) {
      console.error("Error pelunasan:", err);
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;

      if (status === 413) {
        toast.error("Ukuran file terlalu besar (maksimal 4 MB).");
      } else if (typeof detail === "string") {
        toast.error(detail);
      } else if (err?.message === "Network Error") {
        toast.error("Koneksi terputus atau file terlalu besar. Coba screenshot ulang bukti transfer.");
      } else {
        toast.error("Gagal mengirim konfirmasi pelunasan. Silakan coba lagi.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="p-10 text-center text-xs">Memuat invoice...</div>;
  if (!invoice) return <div className="p-10 text-center text-xs">Invoice tidak valid.</div>;

  const packagePrice = parseFloat(invoice.package_price || 0);

  let extraFeesTotal = 0;
  if (invoice.additional_fees && Array.isArray(invoice.additional_fees) && invoice.additional_fees.length > 0) {
    extraFeesTotal = invoice.additional_fees.reduce((acc, item) => acc + (parseFloat(item.amount) || 0), 0);
  } else {
    extraFeesTotal = parseFloat(invoice.extra_time_charge || 0) + parseFloat(invoice.video_charge || 0);
  }

  const totalKeseluruhan = packagePrice + extraFeesTotal;
  const balanceDue = Math.max(totalKeseluruhan - parseFloat(invoice.amount_paid || 0), 0);

  const adminWhatsApp = "628211251570";
  const waText = encodeURIComponent(
    `Halo Admin, saya sudah melunasi invoice ${invoice.invoice_number} atas nama ${invoice.full_name}. Mohon konfirmasinya ya, terima kasih!`
  );
  const waLink = `https://wa.me/${adminWhatsApp}?text=${waText}`;

  return (
    <div className="max-w-xl mx-auto p-4 sm:p-6 bg-white rounded-lg shadow-sm my-4 border border-moss-900/10 font-sans text-[#2C2A29] text-xs">
      <div className="flex justify-between items-center border-b pb-2 mb-3">
        <div>
          <h1 className="text-base font-bold text-moss-900">Radeyaphoto Invoice</h1>
          <p className="text-[11px] text-muted-foreground">{invoice.invoice_number}</p>
        </div>
        <div className="text-right">
          <span className={`text-[10px] px-2 py-0.5 rounded font-semibold uppercase ${balanceDue <= 0 ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
            {balanceDue <= 0 ? 'Lunas (Full)' : 'DP / Belum Lunas'}
          </span>
        </div>
      </div>

      <div className="space-y-1.5 mb-4">
        <p><span className="font-semibold">Nama Klien:</span> {invoice.full_name}</p>
        <p><span className="font-semibold">Paket:</span> {invoice.package_name} ({rupiah(packagePrice)})</p>
        <p><span className="font-semibold">Jadwal:</span> {fmtDate(invoice.shoot_date)} ({invoice.start_time} - {invoice.end_time})</p>
        <p><span className="font-semibold">Lokasi:</span> {invoice.location}</p>
        <hr className="my-1.5" />

        <div className="bg-slate-50 p-2.5 rounded-md border border-slate-200 my-2 space-y-1">
          <p className="text-slate-600">bisa di transfer ke sini yah kak</p>
          <p className="font-bold text-slate-800">BCA Digital (blu): 005506102026  a/n  Ade Sutiawan</p>
          <p className="text-amber-700 font-medium pt-1 border-t border-slate-200 text-[11px]">
            ⚠️ Batas waktu pelunasan paling lambat H-1 sebelum jadwal sesi foto.
          </p>
        </div>

        <div className="flex justify-between">
          <span>Harga Paket:</span>
          <span className="font-medium">{rupiah(packagePrice)}</span>
        </div>

        {invoice.additional_fees && Array.isArray(invoice.additional_fees) && invoice.additional_fees.length > 0 ? (
          invoice.additional_fees.map((fee, idx) => (
            <div key={idx} className="flex justify-between text-amber-700">
              <span>{fee.note || 'Biaya Tambahan'}:</span>
              <span className="font-medium">+{rupiah(fee.amount)}</span>
            </div>
          ))
        ) : (
          <>
            {invoice.extra_time_charge > 0 && (
              <div className="flex justify-between text-amber-700">
                <span>{invoice.extra_time_note ? invoice.extra_time_note : 'Biaya Tambahan'}:</span>
                <span className="font-medium">+{rupiah(invoice.extra_time_charge)}</span>
              </div>
            )}
            {invoice.video_charge > 0 && (
              <div className="flex justify-between text-amber-700">
                <span>{invoice.video_note ? `Video (${invoice.video_note})` : 'Penambahan Video'}:</span>
                <span className="font-medium">+{rupiah(invoice.video_charge)}</span>
              </div>
            )}
          </>
        )}

        <div className="flex justify-between font-bold border-t pt-1.5">
          <span>Total Keseluruhan:</span>
          <span>{rupiah(totalKeseluruhan)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>Sudah Dibayar:</span>
          <span>{rupiah(invoice.amount_paid)}</span>
        </div>
        <div className="flex justify-between text-amber-700 font-bold border-t pt-1.5">
          <span>Sisa Tagihan:</span>
          <span>{rupiah(balanceDue)}</span>
        </div>
      </div>

      {balanceDue > 0 ? (
        <form onSubmit={handleSubmitPelunasan} className="space-y-3 border-t pt-3">
          <h3 className="font-semibold text-xs">Konfirmasi Pelunasan / Pembayaran</h3>
          <div>
            <label className="block text-[11px] font-medium mb-0.5">Nominal Pembayaran / Pelunasan (Rp)</label>
            <Input
              type="number"
              value={amountPaid}
              onChange={(e) => setAmountPaid(e.target.value)}
              className="mt-0.5 bg-white h-8 text-xs"
              placeholder="Masukkan nominal yang ditransfer"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium mb-0.5">Upload Bukti Transfer (Foto/PDF)</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="mt-0.5 block w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-[11px] file:font-semibold file:bg-moss-50 file:text-moss-700 hover:file:bg-moss-100"
              required
            />
          </div>
          <Button type="submit" disabled={submitting} className="w-full h-9 bg-[#065f46] hover:bg-[#044e38] text-white text-xs">
            {submitting ? "Mengirim..." : "Kirim Konfirmasi Pelunasan"}
          </Button>
        </form>
      ) : (
        <div className="space-y-3 border-t pt-3">
          <div className="bg-emerald-50/70 border border-emerald-200/60 p-3 rounded-lg text-center text-emerald-900 font-medium text-xs">
            Pembayaran Anda sudah LUNAS! Terima kasih.
          </div>

          {invoice.proof_file_id && (
            <div className="flex items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-md border border-slate-200">
              <div>
                <span className="font-semibold block text-xs text-moss-900">Bukti Transfer Pelunasan</span>
                <span className="text-[10px] text-muted-foreground">File pelunasan berhasil di-upload</span>
              </div>
              <a
                href={`${api.defaults.baseURL || ""}/files/${invoice.proof_file_id}`}
                target="_blank"
                rel="noreferrer"
              >
                <Button variant="outline" className="h-8 text-xs gap-1 border-moss-900/20 text-moss-900 hover:bg-moss-50">
                  <ExternalLink className="h-3 w-3" /> Lihat Bukti
                </Button>
              </a>
            </div>
          )}

          <a href={waLink} target="_blank" rel="noreferrer">
            <Button className="w-full h-10 rounded-lg bg-[#065f46] hover:bg-[#044e38] text-white font-medium text-xs shadow-sm">
              Konfirmasi ke WhatsApp Admin <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          </a>
        </div>
      )}
    </div>
  );
}
