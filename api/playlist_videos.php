<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

// OPTIONS 요청 처리
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

try {
    // 오류 보고 활성화
    error_reporting(E_ALL);
    ini_set('display_errors', 1);
    
    // 세션 시작
    session_start();
    
    // 로그인 확인
    if (!isset($_SESSION['logged_in']) || $_SESSION['logged_in'] !== true) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => '로그인이 필요합니다.']);
        exit();
    }
    
    // 데이터베이스 연결
    require_once '../config/database.php';
    $database = new Database();
    $db = $database->getConnection();
    
    $userId = $_SESSION['user_id'];
    
    switch ($_SERVER['REQUEST_METHOD']) {
        case 'GET':
            // 재생목록의 동영상 조회
            if (!isset($_GET['playlist_id'])) {
                throw new Exception('재생목록 ID가 필요합니다.');
            }
            
            $playlistId = $_GET['playlist_id'];
            
            // 권한 확인
            $query = "SELECT id FROM playlists WHERE id = :playlist_id AND user_id = :user_id";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':playlist_id', $playlistId);
            $stmt->bindParam(':user_id', $userId);
            $stmt->execute();
            
            if (!$stmt->fetch()) {
                throw new Exception('권한이 없습니다.');
            }
            
            // 동영상 목록 조회
            $query = "SELECT * FROM playlist_videos WHERE playlist_id = :playlist_id ORDER BY added_at DESC";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':playlist_id', $playlistId);
            $stmt->execute();
            
            $videos = $stmt->fetchAll();
            
            echo json_encode([
                'success' => true,
                'videos' => $videos
            ]);
            break;
            
        case 'POST':
            // 재생목록에 동영상 추가
            $input = json_decode(file_get_contents('php://input'), true);
            
            if (!$input || !isset($input['playlist_id']) || !isset($input['video'])) {
                throw new Exception('필수 데이터가 누락되었습니다.');
            }
            
            $playlistId = $input['playlist_id'];
            $video = $input['video'];
            
            // 필수 필드 확인
            if (!isset($video['id']) || !isset($video['title'])) {
                throw new Exception('동영상 정보가 올바르지 않습니다.');
            }
            
            // 권한 확인
            $query = "SELECT id FROM playlists WHERE id = :playlist_id AND user_id = :user_id";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':playlist_id', $playlistId);
            $stmt->bindParam(':user_id', $userId);
            $stmt->execute();
            
            if (!$stmt->fetch()) {
                throw new Exception('권한이 없습니다.');
            }
            
            // 중복 확인
            $query = "SELECT id FROM playlist_videos WHERE playlist_id = :playlist_id AND video_id = :video_id";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':playlist_id', $playlistId);
            $stmt->bindParam(':video_id', $video['id']);
            $stmt->execute();
            
            if ($stmt->fetch()) {
                throw new Exception('이미 재생목록에 추가된 동영상입니다.');
            }
            
            // 동영상 추가
            $query = "INSERT INTO playlist_videos (playlist_id, video_id, title, description, thumbnail, channel_title, duration) 
                     VALUES (:playlist_id, :video_id, :title, :description, :thumbnail, :channel_title, :duration)";
            $stmt = $db->prepare($query);
            $description = $video['description'] ?? '';
            $thumbnail = $video['thumbnail'] ?? '';
            $channelTitle = $video['channelTitle'] ?? '';
            $duration = $video['duration'] ?? '';
            
            $stmt->bindParam(':playlist_id', $playlistId);
            $stmt->bindParam(':video_id', $video['id']);
            $stmt->bindParam(':title', $video['title']);
            $stmt->bindParam(':description', $description);
            $stmt->bindParam(':thumbnail', $thumbnail);
            $stmt->bindParam(':channel_title', $channelTitle);
            $stmt->bindParam(':duration', $duration);
            
            if ($stmt->execute()) {
                echo json_encode([
                    'success' => true,
                    'message' => '동영상이 재생목록에 추가되었습니다.'
                ]);
            } else {
                throw new Exception('동영상 추가에 실패했습니다.');
            }
            break;
            
        case 'DELETE':
            // 재생목록에서 동영상 제거
            if (!isset($_GET['playlist_id']) || !isset($_GET['video_id'])) {
                throw new Exception('재생목록 ID와 동영상 ID가 필요합니다.');
            }
            
            $playlistId = $_GET['playlist_id'];
            $videoId = $_GET['video_id'];
            
            // 권한 확인
            $query = "SELECT p.id FROM playlists p 
                     INNER JOIN playlist_videos pv ON p.id = pv.playlist_id 
                     WHERE p.id = :playlist_id AND p.user_id = :user_id AND pv.video_id = :video_id";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':playlist_id', $playlistId);
            $stmt->bindParam(':user_id', $userId);
            $stmt->bindParam(':video_id', $videoId);
            $stmt->execute();
            
            if (!$stmt->fetch()) {
                throw new Exception('권한이 없거나 동영상을 찾을 수 없습니다.');
            }
            
            // 동영상 제거
            $query = "DELETE FROM playlist_videos WHERE playlist_id = :playlist_id AND video_id = :video_id";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':playlist_id', $playlistId);
            $stmt->bindParam(':video_id', $videoId);
            
            if ($stmt->execute()) {
                echo json_encode([
                    'success' => true,
                    'message' => '동영상이 제거되었습니다.'
                ]);
            } else {
                throw new Exception('동영상 제거에 실패했습니다.');
            }
            break;
            
        default:
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => '허용되지 않은 요청 방법입니다.']);
            break;
    }
    
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => $e->getMessage()
    ]);
} catch (PDOException $e) {
    error_log("Database error: " . $e->getMessage());
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => '서버 오류가 발생했습니다.'
    ]);
}
?>
