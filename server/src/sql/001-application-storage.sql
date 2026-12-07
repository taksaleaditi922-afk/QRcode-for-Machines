CREATE TABLE IF NOT EXISTS application_documents (
  collection_name VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  document_id VARCHAR(191) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  document JSON NOT NULL,
  PRIMARY KEY (collection_name, document_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS application_write_lock (
  id TINYINT UNSIGNED PRIMARY KEY
) ENGINE=InnoDB;

INSERT IGNORE INTO application_write_lock (id) VALUES (1);
