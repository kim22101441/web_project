<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

// OPTIONS 요청 처리
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// POST 요청만 허용
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => '허용되지 않은 요청 방법입니다.']);
    exit();
}

try {
    // 데이터베이스 연결
    require_once '../config/database.php';
    $database = new Database();
    $db = $database->getConnection();
    
    // JSON 데이터 받기
    $input = json_decode(file_get_contents('php://input'), true);
    
    if (!$input) {
        throw new Exception('잘못된 요청 데이터입니다.');
    }
    
    $email = trim($input['email'] ?? '');
    $password = $input['password'] ?? '';
    
    // 입력값 검증
    if (empty($email) || empty($password)) {
        throw new Exception('이메일과 비밀번호를 모두 입력해주세요.');
    }
    
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new Exception('올바른 이메일 형식이 아닙니다.');
    }
    
    // 사용자 조회 (Gongha 테이블 사용)
    $query = "SELECT id, user_id, name, email, user_pw FROM Gongha WHERE email = :email";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':email', $email);
    $stmt->execute();
    
    $user = $stmt->fetch();
    
    if (!$user) {
        throw new Exception('존재하지 않는 이메일입니다.');
    }
    
    // 비밀번호 확인
    if (!password_verify($password, $user['user_pw'])) {
        throw new Exception('비밀번호가 일치하지 않습니다.');
    }
    
    // 세션 시작
    session_start();
    $_SESSION['user_id'] = $user['id'];
    $_SESSION['username'] = $user['name'];
    $_SESSION['user_id_field'] = $user['user_id'];
    $_SESSION['email'] = $user['email'];
    $_SESSION['logged_in'] = true;
    
    // 로그인 성공 응답
    echo json_encode([
        'success' => true,
        'message' => '로그인에 성공했습니다.',
        'user' => [
            'id' => $user['id'],
            'username' => $user['name'],
            'user_id' => $user['user_id'],
            'email' => $user['email']
        ]
    ]);
    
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
