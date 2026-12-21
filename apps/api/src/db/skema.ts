/** Migrasi mengikut urutan. Jangan ubah yang sudah dijalankan; tambah yang baharu di hujung. */
export const MIGRASI: { nama: string; sql: string[] }[] = [
  {
    nama: '001-asas',
    sql: [
      `CREATE TABLE standard_kandungan (
        id INT AUTO_INCREMENT PRIMARY KEY,
        versi VARCHAR(20) NOT NULL, subjek VARCHAR(20) NOT NULL, tahun TINYINT NOT NULL,
        kemahiran TINYINT NOT NULL, kod VARCHAR(10) NOT NULL, tajuk VARCHAR(300) NOT NULL,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        dikemas_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        UNIQUE KEY uk_sk (versi, subjek, tahun, kod)
      )`,
      `CREATE TABLE standard_pembelajaran (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sk_id INT NOT NULL, kod VARCHAR(10) NOT NULL, pernyataan TEXT NOT NULL,
        butiran JSON NOT NULL, kak BOOLEAN NOT NULL DEFAULT FALSE,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        dikemas_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        UNIQUE KEY uk_sp (sk_id, kod),
        FOREIGN KEY (sk_id) REFERENCES standard_kandungan(id)
      )`,
      `CREATE TABLE standard_prestasi (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sk_id INT NOT NULL, tahap TINYINT NOT NULL, pernyataan TEXT NOT NULL,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        dikemas_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        UNIQUE KEY uk_tp (sk_id, tahap),
        FOREIGN KEY (sk_id) REFERENCES standard_kandungan(id)
      )`,
      `CREATE TABLE tema (
        id INT AUTO_INCREMENT PRIMARY KEY,
        versi VARCHAR(20) NOT NULL, subjek VARCHAR(20) NOT NULL, tahun TINYINT NOT NULL,
        susunan INT NOT NULL, nama VARCHAR(80) NOT NULL, situasi JSON NOT NULL,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        dikemas_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        UNIQUE KEY uk_tema (versi, subjek, tahun, nama)
      )`,
      `CREATE TABLE tema_sp (
        tema_id INT NOT NULL, sp_id INT NOT NULL,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (tema_id, sp_id),
        FOREIGN KEY (tema_id) REFERENCES tema(id) ON DELETE CASCADE,
        FOREIGN KEY (sp_id) REFERENCES standard_pembelajaran(id)
      )`,
      `CREATE TABLE pengguna (
        id INT AUTO_INCREMENT PRIMARY KEY,
        google_id VARCHAR(64) NOT NULL, emel VARCHAR(254) NOT NULL, nama VARCHAR(120) NOT NULL,
        sekolah VARCHAR(160) NULL, tahun JSON NOT NULL, peranan ENUM('guru','admin') NOT NULL DEFAULT 'guru',
        onboarding_pada DATETIME(3) NULL,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        dikemas_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        UNIQUE KEY uk_google (google_id)
      )`,
      `CREATE TABLE sesi (
        token_hash CHAR(64) PRIMARY KEY,
        pengguna_id INT NOT NULL, tamat_pada DATETIME(3) NOT NULL,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        FOREIGN KEY (pengguna_id) REFERENCES pengguna(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE dokumen (
        id CHAR(16) PRIMARY KEY,
        pengguna_id INT NOT NULL,
        jenis ENUM('lembaran_kerja','bahan_mengajar','modul_latihan','soalan_pentaksiran') NOT NULL,
        tajuk VARCHAR(160) NOT NULL, tahun TINYINT NOT NULL, tema JSON NOT NULL,
        permintaan JSON NOT NULL, kandungan JSON NULL, kandungan_asal JSON NULL,
        versi INT NOT NULL DEFAULT 0,
        status ENUM('queued','running','done','failed') NOT NULL DEFAULT 'queued',
        peringkat VARCHAR(20) NULL, butiran_peringkat VARCHAR(200) NULL, ralat VARCHAR(500) NULL,
        semakan JSON NULL, model VARCHAR(80) NULL, versi_prompt VARCHAR(40) NULL,
        kos_kuota INT NOT NULL DEFAULT 0, tarikh_kuota DATE NULL, kuota_dipulangkan BOOLEAN NOT NULL DEFAULT FALSE,
        mula_pada DATETIME(3) NULL, siap_pada DATETIME(3) NULL,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        dikemas_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        KEY ix_pemilik (pengguna_id, dikemas_pada),
        FOREIGN KEY (pengguna_id) REFERENCES pengguna(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE dokumen_sp (
        dokumen_id CHAR(16) NOT NULL, sp_id INT NOT NULL,
        PRIMARY KEY (dokumen_id, sp_id),
        FOREIGN KEY (dokumen_id) REFERENCES dokumen(id) ON DELETE CASCADE,
        FOREIGN KEY (sp_id) REFERENCES standard_pembelajaran(id)
      )`,
      `CREATE TABLE kerja (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        dokumen_id CHAR(16) NOT NULL,
        jenis ENUM('jana','jana_blok','eksport') NOT NULL,
        lorong ENUM('jana','eksport') NOT NULL,
        muatan JSON NOT NULL, kunci_unik CHAR(64) NULL,
        status ENUM('queued','running','done','failed') NOT NULL DEFAULT 'queued',
        cubaan INT NOT NULL DEFAULT 0, dikunci_pada DATETIME(3) NULL, ralat VARCHAR(500) NULL,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        dikemas_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        KEY ix_baris (lorong, status, id),
        KEY ix_dokumen (dokumen_id, status),
        FOREIGN KEY (dokumen_id) REFERENCES dokumen(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE fail_eksport (
        id INT AUTO_INCREMENT PRIMARY KEY,
        dokumen_id CHAR(16) NOT NULL, format ENUM('pdf','docx') NOT NULL, salinan ENUM('murid','guru') NOT NULL,
        hash CHAR(64) NOT NULL, kunci VARCHAR(200) NOT NULL,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        UNIQUE KEY uk_fail (dokumen_id, format, salinan, hash),
        FOREIGN KEY (dokumen_id) REFERENCES dokumen(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE penggunaan (
        pengguna_id INT NOT NULL, tarikh DATE NOT NULL,
        kiraan INT NOT NULL DEFAULT 0, kiraan_blok INT NOT NULL DEFAULT 0,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        dikemas_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (pengguna_id, tarikh),
        FOREIGN KEY (pengguna_id) REFERENCES pengguna(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE maklum_balas (
        id INT AUTO_INCREMENT PRIMARY KEY,
        dokumen_id CHAR(16) NOT NULL, pengguna_id INT NOT NULL, blok_id VARCHAR(40) NULL,
        penilaian TINYINT NULL, komen VARCHAR(1000) NULL,
        dicipta_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        KEY ix_masa (dicipta_pada),
        FOREIGN KEY (dokumen_id) REFERENCES dokumen(id) ON DELETE CASCADE,
        FOREIGN KEY (pengguna_id) REFERENCES pengguna(id) ON DELETE CASCADE
      )`,
    ],
  },
]
