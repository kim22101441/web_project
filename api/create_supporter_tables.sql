-- supporterProfile 관련 테이블 생성
-- ADO 팬 후원자 프로필 관리 시스템

-- 사용자 프로필 확장 테이블
CREATE TABLE IF NOT EXISTS user_profiles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    display_name VARCHAR(100),
    bio TEXT,
    avatar_url VARCHAR(500),
    favorite_ado_song VARCHAR(200),
    join_date DATE,
    supporter_level ENUM('fan', 'supporter', 'vip', 'premium') DEFAULT 'fan',
    total_playlists INT DEFAULT 0,
    total_listening_time INT DEFAULT 0, -- 분 단위
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES Gongha(id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_profile (user_id)
);

-- 후원자 등급별 혜택 테이블
CREATE TABLE IF NOT EXISTS supporter_benefits (
    id INT AUTO_INCREMENT PRIMARY KEY,
    level ENUM('fan', 'supporter', 'vip', 'premium') NOT NULL,
    level_name VARCHAR(50) NOT NULL,
    description TEXT,
    max_playlists INT DEFAULT 5,
    custom_themes BOOLEAN DEFAULT FALSE,
    priority_support BOOLEAN DEFAULT FALSE,
    exclusive_content BOOLEAN DEFAULT FALSE,
    badge_color VARCHAR(7) DEFAULT '#DC143C',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 사용자 활동 로그 테이블
CREATE TABLE IF NOT EXISTS user_activity_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    activity_type ENUM('login', 'playlist_create', 'playlist_play', 'song_like', 'share') NOT NULL,
    activity_data JSON,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES Gongha(id) ON DELETE CASCADE,
    INDEX idx_user_activity (user_id, created_at),
    INDEX idx_activity_type (activity_type)
);

-- 사용자 통계 테이블
CREATE TABLE IF NOT EXISTS user_statistics (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    total_playlists_created INT DEFAULT 0,
    total_songs_played INT DEFAULT 0,
    total_listening_minutes INT DEFAULT 0,
    favorite_genre VARCHAR(50),
    most_played_song VARCHAR(200),
    last_active_date DATE,
    streak_days INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES Gongha(id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_stats (user_id)
);

-- 후원자 등급별 혜택 데이터 삽입
INSERT INTO supporter_benefits (level, level_name, description, max_playlists, custom_themes, priority_support, exclusive_content, badge_color) VALUES
('fan', 'ADO 팬', '기본 사용자 - ADO 음악을 사랑하는 모든 분들', 5, FALSE, FALSE, FALSE, '#DC143C'),
('supporter', '후원자', 'ADO를 적극적으로 후원하는 분들 - 더 많은 플레이리스트 생성 가능', 15, TRUE, FALSE, FALSE, '#FF6B6B'),
('vip', 'VIP 멤버', '특별한 혜택을 받는 VIP 멤버 - 우선 지원 및 특별 콘텐츠', 30, TRUE, TRUE, TRUE, '#FFD700'),
('premium', '프리미엄', '최고 등급의 프리미엄 멤버 - 모든 기능 무제한 사용', 999, TRUE, TRUE, TRUE, '#9B59B6');

-- 인덱스 추가
CREATE INDEX idx_user_profiles_supporter_level ON user_profiles(supporter_level);
CREATE INDEX idx_user_profiles_join_date ON user_profiles(join_date);
CREATE INDEX idx_activity_logs_created_at ON user_activity_logs(created_at);
CREATE INDEX idx_user_stats_last_active ON user_statistics(last_active_date);
