<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

// OPTIONS 요청 처리
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config/database.php';

class SupporterProfileAPI {
    private $db;
    
    public function __construct() {
        $database = new Database();
        $this->db = $database->getConnection();
    }
    
    /**
     * 사용자 프로필 조회
     */
    public function getUserProfile($userId) {
        try {
            $stmt = $this->db->prepare("
                SELECT 
                    up.*,
                    sb.level_name,
                    sb.description as level_description,
                    sb.max_playlists,
                    sb.custom_themes,
                    sb.priority_support,
                    sb.exclusive_content,
                    sb.badge_color,
                    us.total_playlists_created,
                    us.total_songs_played,
                    us.total_listening_minutes,
                    us.favorite_genre,
                    us.most_played_song,
                    us.last_active_date,
                    us.streak_days
                FROM user_profiles up
                LEFT JOIN supporter_benefits sb ON up.supporter_level = sb.level
                LEFT JOIN user_statistics us ON up.user_id = us.user_id
                WHERE up.user_id = ?
            ");
            
            $stmt->execute([$userId]);
            $profile = $stmt->fetch(PDO::FETCH_ASSOC);
            
            if (!$profile) {
                // 프로필이 없으면 기본 프로필 생성
                $profile = $this->createDefaultProfile($userId);
            }
            
            return [
                'success' => true,
                'profile' => $profile
            ];
            
        } catch (Exception $e) {
            return [
                'success' => false,
                'message' => '프로필 조회 실패: ' . $e->getMessage()
            ];
        }
    }
    
    /**
     * 기본 프로필 생성
     */
    private function createDefaultProfile($userId) {
        try {
            // 사용자 기본 정보 조회
            $stmt = $this->db->prepare("SELECT username FROM Gongha WHERE id = ?");
            $stmt->execute([$userId]);
            $user = $stmt->fetch(PDO::FETCH_ASSOC);
            
            if (!$user) {
                throw new Exception('사용자를 찾을 수 없습니다.');
            }
            
            // 기본 프로필 생성
            $stmt = $this->db->prepare("
                INSERT INTO user_profiles (user_id, display_name, supporter_level, join_date)
                VALUES (?, ?, 'fan', CURDATE())
            ");
            $stmt->execute([$userId, $user['username']]);
            
            // 기본 통계 생성
            $stmt = $this->db->prepare("
                INSERT INTO user_statistics (user_id, last_active_date)
                VALUES (?, CURDATE())
            ");
            $stmt->execute([$userId]);
            
            // 생성된 프로필 조회
            return $this->getUserProfile($userId)['profile'];
            
        } catch (Exception $e) {
            throw new Exception('기본 프로필 생성 실패: ' . $e->getMessage());
        }
    }
    
    /**
     * 프로필 업데이트
     */
    public function updateProfile($userId, $profileData) {
        try {
            $allowedFields = ['display_name', 'bio', 'avatar_url', 'favorite_ado_song'];
            $updateFields = [];
            $values = [];
            
            foreach ($allowedFields as $field) {
                if (isset($profileData[$field])) {
                    $updateFields[] = "$field = ?";
                    $values[] = $profileData[$field];
                }
            }
            
            if (empty($updateFields)) {
                throw new Exception('업데이트할 필드가 없습니다.');
            }
            
            $values[] = $userId;
            
            $stmt = $this->db->prepare("
                UPDATE user_profiles 
                SET " . implode(', ', $updateFields) . ", updated_at = CURRENT_TIMESTAMP
                WHERE user_id = ?
            ");
            
            $stmt->execute($values);
            
            return [
                'success' => true,
                'message' => '프로필이 업데이트되었습니다.'
            ];
            
        } catch (Exception $e) {
            return [
                'success' => false,
                'message' => '프로필 업데이트 실패: ' . $e->getMessage()
            ];
        }
    }
    
    /**
     * 후원자 등급 업그레이드
     */
    public function upgradeSupporterLevel($userId, $newLevel) {
        try {
            $validLevels = ['fan', 'supporter', 'vip', 'premium'];
            if (!in_array($newLevel, $validLevels)) {
                throw new Exception('유효하지 않은 등급입니다.');
            }
            
            $stmt = $this->db->prepare("
                UPDATE user_profiles 
                SET supporter_level = ?, updated_at = CURRENT_TIMESTAMP
                WHERE user_id = ?
            ");
            
            $stmt->execute([$newLevel, $userId]);
            
            return [
                'success' => true,
                'message' => '후원자 등급이 업그레이드되었습니다.'
            ];
            
        } catch (Exception $e) {
            return [
                'success' => false,
                'message' => '등급 업그레이드 실패: ' . $e->getMessage()
            ];
        }
    }
    
    /**
     * 활동 로그 기록
     */
    public function logActivity($userId, $activityType, $activityData = null) {
        try {
            $stmt = $this->db->prepare("
                INSERT INTO user_activity_logs (user_id, activity_type, activity_data, ip_address, user_agent)
                VALUES (?, ?, ?, ?, ?)
            ");
            
            $stmt->execute([
                $userId,
                $activityType,
                $activityData ? json_encode($activityData) : null,
                $_SERVER['REMOTE_ADDR'] ?? null,
                $_SERVER['HTTP_USER_AGENT'] ?? null
            ]);
            
            // 통계 업데이트
            $this->updateStatistics($userId, $activityType);
            
            return [
                'success' => true,
                'message' => '활동이 기록되었습니다.'
            ];
            
        } catch (Exception $e) {
            return [
                'success' => false,
                'message' => '활동 기록 실패: ' . $e->getMessage()
            ];
        }
    }
    
    /**
     * 통계 업데이트
     */
    private function updateStatistics($userId, $activityType) {
        try {
            switch ($activityType) {
                case 'playlist_create':
                    $stmt = $this->db->prepare("
                        UPDATE user_statistics 
                        SET total_playlists_created = total_playlists_created + 1,
                            last_active_date = CURDATE(),
                            updated_at = CURRENT_TIMESTAMP
                        WHERE user_id = ?
                    ");
                    $stmt->execute([$userId]);
                    break;
                    
                case 'song_like':
                    $stmt = $this->db->prepare("
                        UPDATE user_statistics 
                        SET total_songs_played = total_songs_played + 1,
                            last_active_date = CURDATE(),
                            updated_at = CURRENT_TIMESTAMP
                        WHERE user_id = ?
                    ");
                    $stmt->execute([$userId]);
                    break;
            }
            
        } catch (Exception $e) {
            error_log('통계 업데이트 실패: ' . $e->getMessage());
        }
    }
    
    /**
     * 후원자 등급별 혜택 조회
     */
    public function getSupporterBenefits() {
        try {
            $stmt = $this->db->prepare("
                SELECT * FROM supporter_benefits 
                ORDER BY FIELD(level, 'fan', 'supporter', 'vip', 'premium')
            ");
            $stmt->execute();
            $benefits = $stmt->fetchAll(PDO::FETCH_ASSOC);
            
            return [
                'success' => true,
                'benefits' => $benefits
            ];
            
        } catch (Exception $e) {
            return [
                'success' => false,
                'message' => '혜택 조회 실패: ' . $e->getMessage()
            ];
        }
    }
    
    /**
     * 사용자 활동 히스토리 조회
     */
    public function getUserActivityHistory($userId, $limit = 20) {
        try {
            $stmt = $this->db->prepare("
                SELECT activity_type, activity_data, created_at
                FROM user_activity_logs
                WHERE user_id = ?
                ORDER BY created_at DESC
                LIMIT ?
            ");
            $stmt->execute([$userId, $limit]);
            $activities = $stmt->fetchAll(PDO::FETCH_ASSOC);
            
            return [
                'success' => true,
                'activities' => $activities
            ];
            
        } catch (Exception $e) {
            return [
                'success' => false,
                'message' => '활동 히스토리 조회 실패: ' . $e->getMessage()
            ];
        }
    }
}

// API 요청 처리
$api = new SupporterProfileAPI();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

try {
    switch ($method) {
        case 'GET':
            switch ($action) {
                case 'profile':
                    $userId = $_GET['user_id'] ?? null;
                    if (!$userId) {
                        throw new Exception('사용자 ID가 필요합니다.');
                    }
                    echo json_encode($api->getUserProfile($userId));
                    break;
                    
                case 'benefits':
                    echo json_encode($api->getSupporterBenefits());
                    break;
                    
                case 'activity':
                    $userId = $_GET['user_id'] ?? null;
                    $limit = $_GET['limit'] ?? 20;
                    if (!$userId) {
                        throw new Exception('사용자 ID가 필요합니다.');
                    }
                    echo json_encode($api->getUserActivityHistory($userId, $limit));
                    break;
                    
                default:
                    throw new Exception('유효하지 않은 액션입니다.');
            }
            break;
            
        case 'POST':
            $input = json_decode(file_get_contents('php://input'), true);
            
            switch ($action) {
                case 'update':
                    $userId = $input['user_id'] ?? null;
                    $profileData = $input['profile'] ?? [];
                    if (!$userId) {
                        throw new Exception('사용자 ID가 필요합니다.');
                    }
                    echo json_encode($api->updateProfile($userId, $profileData));
                    break;
                    
                case 'upgrade':
                    $userId = $input['user_id'] ?? null;
                    $newLevel = $input['level'] ?? null;
                    if (!$userId || !$newLevel) {
                        throw new Exception('사용자 ID와 등급이 필요합니다.');
                    }
                    echo json_encode($api->upgradeSupporterLevel($userId, $newLevel));
                    break;
                    
                case 'log':
                    $userId = $input['user_id'] ?? null;
                    $activityType = $input['activity_type'] ?? null;
                    $activityData = $input['activity_data'] ?? null;
                    if (!$userId || !$activityType) {
                        throw new Exception('사용자 ID와 활동 타입이 필요합니다.');
                    }
                    echo json_encode($api->logActivity($userId, $activityType, $activityData));
                    break;
                    
                default:
                    throw new Exception('유효하지 않은 액션입니다.');
            }
            break;
            
        default:
            throw new Exception('지원하지 않는 HTTP 메서드입니다.');
    }
    
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => $e->getMessage()
    ]);
}
?>
