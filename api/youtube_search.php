<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Cache-Control: public, max-age=300'); // 5분 캐시
header('Expires: ' . gmdate('D, d M Y H:i:s', time() + 300) . ' GMT');

// OPTIONS 요청 처리
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

try {
    // YouTube API 키
    $apiKey = 'AIzaSyAdWSY3LUHe3aIbHgwX_7LKbqOk1dmSmow';
    
    // 요청 데이터 받기
    $input = json_decode(file_get_contents('php://input'), true);
    $query = $input['query'] ?? '';
    
    if (empty($query)) {
        throw new Exception('검색어가 필요합니다.');
    }
    
    // YouTube API 호출
    $searchUrl = "https://www.googleapis.com/youtube/v3/search?part=snippet&q=" . urlencode($query) . "&type=video&maxResults=12&key=" . $apiKey;
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $searchUrl);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    curl_setopt($ch, CURLOPT_TIMEOUT, 30);
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    
    if ($httpCode !== 200) {
        throw new Exception('YouTube API 호출에 실패했습니다. HTTP 코드: ' . $httpCode);
    }
    
    $data = json_decode($response, true);
    
    if (!$data || !isset($data['items'])) {
        throw new Exception('YouTube API 응답이 올바르지 않습니다.');
    }
    
    // 비디오 ID 추출
    $videoIds = [];
    $videos = [];
    
    foreach ($data['items'] as $item) {
        if (isset($item['id']['videoId'])) {
            $videoIds[] = $item['id']['videoId'];
            $videos[] = [
                'id' => $item['id']['videoId'],
                'title' => $item['snippet']['title'],
                'description' => $item['snippet']['description'],
                'thumbnail' => $item['snippet']['thumbnails']['high']['url'] ?? $item['snippet']['thumbnails']['medium']['url'],
                'channelTitle' => $item['snippet']['channelTitle'],
                'publishedAt' => $item['snippet']['publishedAt']
            ];
        }
    }
    
    // 비디오 상세 정보 가져오기 (재생 시간 등)
    if (!empty($videoIds)) {
        $detailsUrl = "https://www.googleapis.com/youtube/v3/videos?part=contentDetails,statistics&id=" . implode(',', $videoIds) . "&key=" . $apiKey;
        
        $ch = curl_init();
        curl_setopt($ch, CURLOPT_URL, $detailsUrl);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
        curl_setopt($ch, CURLOPT_TIMEOUT, 30);
        
        $detailsResponse = curl_exec($ch);
        $detailsHttpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        
        if ($detailsHttpCode === 200) {
            $detailsData = json_decode($detailsResponse, true);
            
            if ($detailsData && isset($detailsData['items'])) {
                foreach ($detailsData['items'] as $detail) {
                    $videoId = $detail['id'];
                    
                    // 해당 비디오 찾기
                    foreach ($videos as &$video) {
                        if ($video['id'] === $videoId) {
                            $video['duration'] = $detail['contentDetails']['duration'];
                            $video['viewCount'] = $detail['statistics']['viewCount'] ?? '0';
                            break;
                        }
                    }
                }
            }
        }
    }
    
    echo json_encode([
        'success' => true,
        'videos' => $videos,
        'totalResults' => $data['pageInfo']['totalResults'] ?? 0
    ]);
    
} catch (Exception $e) {
    error_log("YouTube API 오류: " . $e->getMessage());
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => $e->getMessage()
    ]);
}
?>
