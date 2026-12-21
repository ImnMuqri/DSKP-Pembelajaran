/** Gaya cetakan: hitam putih sahaja, dikongsi oleh pratonton web dan PDF. */
export const CSS_CETAK = `
.cetak{font-family:'Andika',sans-serif;font-size:var(--ck-teks);line-height:1.5;color:#000;box-sizing:border-box;text-align:left}
.cetak *{box-sizing:border-box}
.cetak p,.cetak h1,.cetak h2,.cetak h3,.cetak ul,.cetak ol{margin:0;padding:0;font-family:inherit}
.cetak ul{padding-left:1.4em;list-style:disc}
.ck-ukur{width:170mm}
.ck-item{display:flow-root}
.ck-halaman{position:relative;width:210mm;min-height:297mm;padding:20mm;background:#fff}
.ck-kandungan{width:170mm;min-height:257mm}
.ck-kaki{position:absolute;left:20mm;right:20mm;bottom:7mm;display:flex;justify-content:space-between;align-items:flex-end;gap:8mm;border-top:.3mm solid #000;padding-top:1.5mm;font-size:8pt;line-height:1.35}
.ck-kaki span:last-child{white-space:nowrap}
.ck-kepala{text-align:center;padding-bottom:4mm}
.ck-kepala>p{font-size:12pt}
.cetak .ck-sekolah{font-size:11pt;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.ck-kepala h1{font-size:16pt;line-height:1.35;font-weight:700}
.ck-kepala hr{border:0;border-top:.5mm solid #000;margin:4mm 0 0}
.ck-nama{display:flex;flex-wrap:wrap;gap:3mm 5mm;margin-top:5mm;font-size:12pt;text-align:left}
.ck-nama span{display:flex;align-items:flex-end;gap:2mm;white-space:nowrap}
.ck-nama i{flex:1;border-bottom:.35mm solid #000;height:6mm;min-width:12mm}
.ck-n1{flex:1 1 100%}.ck-n2{flex:1 1 40mm}
.ck-bahagian{padding:4mm 0 2mm}
.ck-bahagian h2,.ck-tp h2{font-size:1.08em;font-weight:700;line-height:1.35}
.ck-kulit{min-height:250mm;text-align:center;border:.7mm solid #000;border-radius:5mm;padding:16mm 12mm;font-size:12pt}
.ck-kulit h1{font-size:32pt;line-height:1.25;margin:16mm 0 6mm}
.cetak .ck-kulit-tahun{font-size:22pt;font-weight:700;margin-bottom:10mm}
.ck-kulit-tema{margin-bottom:6mm;font-size:16pt;font-weight:700}
.ck-kulit h2{font-size:13pt;margin:12mm 0 2mm;text-align:left}
.ck-kulit ul{text-align:left;font-size:11pt}
.ck-skema{font-size:12pt;padding:1mm 0}
.ck-skema h3{font-size:12pt;font-weight:700;padding-top:2mm}
.ck-tp{padding-top:6mm;font-size:12pt}
.bk{display:flex;gap:3mm;align-items:flex-start;padding:2.2mm 0}
.bk-no{font-weight:700;min-width:1.7em;flex:none}
.bk-isi{flex:1;min-width:0;overflow-wrap:anywhere}
.bk-tepi{display:flex;flex-direction:column;align-items:flex-end;gap:1mm;flex:none;font-size:9pt;line-height:1.3;padding-top:1mm}
.bk-tag{border:.25mm solid #000;border-radius:3mm;padding:.3mm 2mm;white-space:nowrap}
.bk-markah{white-space:nowrap;font-size:10.5pt}
.bk-jawapan{font-weight:700;font-style:italic}
.bk-kecil{font-size:.7em}
.bk-tebal,.bk-tajuk{font-weight:700}
.bk-prosa{white-space:pre-line}
.bk-petikan,.bk-nota,.bk-rangsangan{border:.35mm solid #000;border-radius:3mm;padding:4mm 5mm}
.bk-petikan .bk-tajuk{text-align:center;padding-bottom:1.5mm}
.bk-skrip{border:.6mm double #000;border-width:1.2mm;padding:3mm 4mm;font-size:12pt}
.bk-dialog p{display:flex;gap:1.5mm;padding-bottom:1.2mm}
.bk-puisi{text-align:center}
.bk-puisi .bk-rangkap{padding-top:4mm}
.cetak .bk-nota-guru{font-size:11pt;font-style:italic;padding-top:3mm}
.bk-kad{display:grid;grid-template-columns:1fr 1fr;gap:3mm}
.bk-kad>div{border:.5mm dashed #000;border-radius:2mm;min-height:34mm;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2mm}
.bk-kad-kata{font-size:28pt;font-weight:700;line-height:1.2}
.bk-kad-suku{font-size:15pt}
.bk-jadual{border-collapse:collapse;width:100%;font-size:.9em}
.bk-jadual th,.bk-jadual td{border:.3mm solid #000;padding:1.5mm 2.5mm;text-align:left;vertical-align:top}
.cetak .bk-pilihan{list-style:none;display:grid;grid-template-columns:1fr 1fr;gap:1.5mm 6mm;padding-top:1.5mm}
.bk-pilihan li{display:flex;gap:2.5mm;align-items:baseline}
.bk-huruf{display:inline-flex;align-items:center;justify-content:center;width:1.65em;height:1.65em;border:.35mm solid #000;border-radius:50%;flex:none;font-size:.8em;font-family:inherit;color:#000;background:#fff;padding:0}
.bk-betul{font-weight:700;font-style:italic}
.bk-betul .bk-huruf{border-width:.9mm}
.cetak .bk-bank{display:flex;flex-wrap:wrap;gap:2mm;justify-content:center;border:.35mm solid #000;border-radius:2mm;padding:1.5mm 3mm;margin-bottom:2mm}
.bk-bank span{padding:0 2mm}
.bk-ayat-kosong{line-height:1.9}
.bk-kosong{display:inline-block;min-width:32mm;border-bottom:.35mm solid #000;text-align:center;line-height:1.3}
.bk-padanan{width:100%;border-collapse:separate;border-spacing:0 2mm}
.bk-petak-isi:not(:empty){border:.35mm solid #000;border-radius:2mm;padding:1.5mm 3mm;width:38%}
.bk-titik{width:9mm;text-align:center}
.bk-betul-salah{display:flex;justify-content:space-between;gap:4mm;align-items:flex-end}
.bk-kurungan{white-space:nowrap}.bk-ruang{display:inline-block;width:14mm}
.bk-susun{display:flex;flex-wrap:wrap;gap:2.5mm;align-items:center}
.bk-petak-teks{border:.4mm solid #000;border-radius:2mm;padding:.8mm 4mm;font-weight:700}
.bk-jawab-baris{flex:1;min-width:45mm;border-bottom:.4mm solid #000;min-height:var(--ck-baris);display:flex;align-items:flex-end}
.bk-susun-perkataan .bk-anak-panah{display:none}
.bk-susun-perkataan .bk-jawab-baris{flex:1 1 100%}
.cetak .bk-susun-ayat{list-style:none;padding:0}
.bk-susun-ayat li{display:flex;gap:3mm;padding-bottom:1.5mm}
.bk-petak-kecil{width:9mm;height:9mm;border:.35mm solid #000;flex:none;display:flex;align-items:center;justify-content:center}
.bk-pecah{display:flex;flex-wrap:wrap;gap:3mm;align-items:center}
.bk-pecah-kata{min-width:42mm;font-weight:700}
.bk-petak{width:var(--ck-petak-l);height:var(--ck-petak-t);border:.45mm solid #000;border-radius:1.5mm;display:flex;align-items:center;justify-content:center}
.bk-garisan{display:block;height:var(--ck-baris);border-bottom:.35mm solid #000}
@media print{@page{size:A4;margin:0}body{margin:0}.ck-halaman{break-after:page}.ck-halaman:last-child{break-after:auto}}
`
/** Gaya mod sunting, untuk skrin sahaja. */
export const CSS_SUNTING = `
.bk-sunting{background:#FFF8E1;outline:2px solid #FFC94A;border-radius:4px;padding:0 3px;min-width:1em;display:inline-block;max-width:100%;white-space:pre-wrap}
.bk-sunting:focus{outline-color:#3B32C8}
.bk-tukar,.bk-padanan select{font:inherit;font-size:.8em;border:2px solid #3B32C8;border-radius:99px;background:#EEEBFC;color:#1E1B4B;padding:2px 12px;cursor:pointer}
button.bk-huruf{cursor:pointer;border-color:#3B32C8}
button.bk-huruf[aria-pressed=true]{background:#3B32C8;color:#fff}
.cetak .bk-ralat,.bk-ralat{font:700 14px/1.4 'Nunito',sans-serif;color:#9B1C1C;margin:4px 0 0}
`
