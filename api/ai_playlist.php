<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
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
    $method = $_SERVER['REQUEST_METHOD'];
    
    if ($method === 'POST') {
        $input = json_decode(file_get_contents('php://input'), true);
        
        if (!$input) {
            throw new Exception('잘못된 요청 데이터입니다.');
        }
        
        $action = $input['action'] ?? '';
        
        switch ($action) {
            case 'create_ai_playlist':
                createAIPlaylist($db, $userId, $input);
                break;
                
            case 'get_ai_recommendations':
                getAIRecommendations($db, $userId, $input);
                break;
                
            default:
                throw new Exception('지원하지 않는 액션입니다.');
        }
    } else {
        throw new Exception('지원하지 않는 HTTP 메서드입니다.');
    }
    
} catch (Exception $e) {
    error_log("AI 플레이리스트 API 오류: " . $e->getMessage());
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => $e->getMessage()
    ]);
}

/**
 * AI 추천 플레이리스트 생성
 */
function createAIPlaylist($db, $userId, $input) {
    $searchQuery = $input['search_query'] ?? '';
    $recommendedVideos = $input['recommended_videos'] ?? [];
    
    if (empty($searchQuery) || empty($recommendedVideos)) {
        throw new Exception('검색어와 추천 비디오가 필요합니다.');
    }
    
    // 플레이리스트 이름 생성 (이모지 제거로 문자셋 문제 해결)
    $playlistName = "AI 추천: {$searchQuery} 관련 음악";
    
    // 중복 체크: 같은 이름의 AI 플레이리스트가 이미 존재하는지 확인
    $checkQuery = "SELECT id, name FROM playlists WHERE user_id = ? AND is_ai_generated = 1";
    $checkStmt = $db->prepare($checkQuery);
    $checkStmt->bindParam(1, $userId);
    $checkStmt->execute();
    $existingPlaylists = $checkStmt->fetchAll();
    
    // 정확한 이름 매칭 확인
    foreach ($existingPlaylists as $existing) {
        if ($existing['name'] === $playlistName) {
            error_log("중복 AI 플레이리스트 발견: {$playlistName} (ID: {$existing['id']})");
            throw new Exception('이미 같은 검색어로 생성된 AI 플레이리스트가 있습니다.');
        }
    }
    
    // 플레이리스트 생성
    $query = "INSERT INTO playlists (user_id, name, description, is_ai_generated, created_at) VALUES (?, ?, ?, 1, NOW())";
    $stmt = $db->prepare($query);
    $description = "AI가 '{$searchQuery}' 검색어를 분석하여 선별한 고품질 음악들입니다.";
    $stmt->bindParam(1, $userId);
    $stmt->bindParam(2, $playlistName);
    $stmt->bindParam(3, $description);
    
    if (!$stmt->execute()) {
        throw new Exception('AI 플레이리스트 생성에 실패했습니다.');
    }
    
    $playlistId = $db->lastInsertId();
    
    // 추천 비디오들을 플레이리스트에 추가
    $addedCount = 0;
    foreach ($recommendedVideos as $video) {
        try {
            // playlist_videos 테이블의 실제 컬럼명에 맞춰 수정
            $videoQuery = "INSERT INTO playlist_videos (playlist_id, video_id, title, description, thumbnail, channel_title, duration, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())";
            $videoStmt = $db->prepare($videoQuery);
            
            $description = $video['description'] ?? '';
            $thumbnail = $video['thumbnail'] ?? '';
            $channelTitle = $video['channelTitle'] ?? '';
            $duration = $video['duration'] ?? '';
            
            $videoStmt->bindParam(1, $playlistId);
            $videoStmt->bindParam(2, $video['id']);
            $videoStmt->bindParam(3, $video['title']);
            $videoStmt->bindParam(4, $description);
            $videoStmt->bindParam(5, $thumbnail);
            $videoStmt->bindParam(6, $channelTitle);
            $videoStmt->bindParam(7, $duration);
            
            if ($videoStmt->execute()) {
                $addedCount++;
                error_log("비디오 추가 성공: {$video['title']} (ID: {$video['id']})");
            } else {
                error_log("비디오 추가 실패: {$video['title']} - " . implode(', ', $videoStmt->errorInfo()));
            }
        } catch (Exception $e) {
            // 개별 비디오 추가 실패는 로그만 남기고 계속 진행
            error_log("비디오 추가 실패: {$video['title']} - " . $e->getMessage());
        }
    }
    
    // 플레이리스트 정보 조회
    $playlistQuery = "SELECT * FROM playlists WHERE id = ?";
    $playlistStmt = $db->prepare($playlistQuery);
    $playlistStmt->bindParam(1, $playlistId);
    $playlistStmt->execute();
    $playlist = $playlistStmt->fetch();
    
    echo json_encode([
        'success' => true,
        'message' => 'AI 추천 플레이리스트가 생성되었습니다.',
        'playlist' => $playlist,
        'added_videos' => $addedCount,
        'total_recommended' => count($recommendedVideos)
    ]);
}

/**
 * AI 추천 가져오기
 */
function getAIRecommendations($db, $userId, $input) {
    $searchQuery = $input['search_query'] ?? '';
    $limit = $input['limit'] ?? 10;
    
    if (empty($searchQuery)) {
        throw new Exception('검색어가 필요합니다.');
    }
    
    // 사용자의 기존 플레이리스트 분석
    $userPlaylistsQuery = "SELECT pv.video_title, pv.video_id FROM playlist_videos pv 
                          JOIN playlists p ON pv.playlist_id = p.id 
                          WHERE p.user_id = ?";
    $userStmt = $db->prepare($userPlaylistsQuery);
    $userStmt->bindParam(1, $userId);
    $userStmt->execute();
    $userVideos = $userStmt->fetchAll();
    
    // 검색어 기반 추천 로직 (실제로는 YouTube API와 연동)
    $recommendations = [
        [
            'id' => 'sample1',
            'title' => 'ADO - ' . $searchQuery . ' 관련 곡 1',
            'thumbnail' => 'https://img.youtube.com/vi/sample1/maxresdefault.jpg',
            'duration' => 'PT3M30S',
            'channelTitle' => 'ADO',
            'viewCount' => '1000000',
            'aiScore' => 95
        ],
        [
            'id' => 'sample2', 
            'title' => 'ADO - ' . $searchQuery . ' 관련 곡 2',
            'thumbnail' => 'https://img.youtube.com/vi/sample2/maxresdefault.jpg',
            'duration' => 'PT4M15S',
            'channelTitle' => 'Universal Music Japan',
            'viewCount' => '500000',
            'aiScore' => 88
        ]
    ];
    
    echo json_encode([
        'success' => true,
        'recommendations' => $recommendations,
        'search_query' => $searchQuery,
        'user_preferences' => [
            'total_playlists' => count($userVideos),
            'preferred_genres' => ['ADO', 'J-Pop']
        ]
    ]);
}
?>
