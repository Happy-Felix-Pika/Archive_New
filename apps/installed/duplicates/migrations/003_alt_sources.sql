-- Де ще є та сама робота. Коли копію з іншого сайту відкидають чи видаляють
-- як дублікат, її посилання лишається на збереженому файлі — щоб відкрити
-- роботу на кожному сайті.
CREATE TABLE IF NOT EXISTS duplicate_alt_sources (
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    file_id    BIGINT NOT NULL,
    source     VARCHAR(32),
    post_id    VARCHAR(64),
    post_url   VARCHAR(512) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_file_url (file_id, post_url(255)),
    INDEX idx_file (file_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
