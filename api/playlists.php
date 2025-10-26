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
            // 재생목록 조회
            $query = "SELECT p.*, COUNT(pv.id) as video_count 
                     FROM playlists p 
                     LEFT JOIN playlist_videos pv ON p.id = pv.playlist_id 
                     WHERE p.user_id = :user_id 
                     GROUP BY p.id 
                     ORDER BY p.created_at DESC";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':user_id', $userId);
            $stmt->execute();
            
            $playlists = $stmt->fetchAll();
            
            echo json_encode([
                'success' => true,
                'playlists' => $playlists
            ]);
            break;
            
        case 'POST':
            // 재생목록 생성
            $input = json_decode(file_get_contents('php://input'), true);
            
            if (!$input || !isset($input['name'])) {
                throw new Exception('재생목록 이름을 입력해주세요.');
            }
            
            $name = trim($input['name']);
            if (empty($name)) {
                throw new Exception('재생목록 이름을 입력해주세요.');
            }
            
            // 중복 확인
            $query = "SELECT id FROM playlists WHERE user_id = :user_id AND name = :name";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':user_id', $userId);
            $stmt->bindParam(':name', $name);
            $stmt->execute();
            
            if ($stmt->fetch()) {
                throw new Exception('이미 존재하는 재생목록 이름입니다.');
            }
            
            // 재생목록 생성
            $query = "INSERT INTO playlists (user_id, name) VALUES (:user_id, :name)";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':user_id', $userId);
            $stmt->bindParam(':name', $name);
            
            if ($stmt->execute()) {
                $playlistId = $db->lastInsertId();
                echo json_encode([
                    'success' => true,
                    'message' => '재생목록이 생성되었습니다.',
                    'playlist' => [
                        'id' => $playlistId,
                        'name' => $name,
                        'video_count' => 0
                    ]
                ]);
            } else {
                throw new Exception('재생목록 생성에 실패했습니다.');
            }
            break;
            
        case 'DELETE':
            // 재생목록 삭제
            if (!isset($_GET['id'])) {
                throw new Exception('재생목록 ID가 필요합니다.');
            }
            
            $playlistId = $_GET['id'];
            
            // 권한 확인
            $query = "SELECT id FROM playlists WHERE id = :playlist_id AND user_id = :user_id";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':playlist_id', $playlistId);
            $stmt->bindParam(':user_id', $userId);
            $stmt->execute();
            
            if (!$stmt->fetch()) {
                throw new Exception('권한이 없습니다.');
            }
            
            // 재생목록 삭제 (CASCADE로 관련 동영상도 삭제됨)
            $query = "DELETE FROM playlists WHERE id = :playlist_id AND user_id = :user_id";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':playlist_id', $playlistId);
            $stmt->bindParam(':user_id', $userId);
            
            if ($stmt->execute()) {
                echo json_encode([
                    'success' => true,
                    'message' => '재생목록이 삭제되었습니다.'
                ]);
            } else {
                throw new Exception('재생목록 삭제에 실패했습니다.');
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
