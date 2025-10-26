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
    
    $username = trim($input['username'] ?? '');
    $email = trim($input['email'] ?? '');
    $password = $input['password'] ?? '';
    
    // 입력값 검증
    if (empty($username) || empty($email) || empty($password)) {
        throw new Exception('모든 필드를 입력해주세요.');
    }
    
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new Exception('올바른 이메일 형식이 아닙니다.');
    }
    
    if (strlen($password) < 6) {
        throw new Exception('비밀번호는 최소 6자 이상이어야 합니다.');
    }
    
    if (strlen($username) < 2) {
        throw new Exception('사용자명은 최소 2자 이상이어야 합니다.');
    }
    
    // 이메일 중복 확인 (Gongha 테이블 사용)
    $query = "SELECT id FROM Gongha WHERE email = :email";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':email', $email);
    $stmt->execute();
    
    if ($stmt->fetch()) {
        throw new Exception('이미 사용 중인 이메일입니다.');
    }
    
    // 사용자명 중복 확인 (Gongha 테이블 사용)
    $query = "SELECT id FROM Gongha WHERE name = :username";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':username', $username);
    $stmt->execute();
    
    if ($stmt->fetch()) {
        throw new Exception('이미 사용 중인 사용자명입니다.');
    }
    
    // 비밀번호 해시화
    $hashedPassword = password_hash($password, PASSWORD_DEFAULT);
    
    // 사용자 ID 생성 (고유한 user_id 생성)
    $user_id = 'user_' . time() . '_' . rand(1000, 9999);
    
    // 사용자 등록 (Gongha 테이블 사용)
    $query = "INSERT INTO Gongha (user_id, user_pw, name, email, created_at) VALUES (:user_id, :password, :username, :email, NOW())";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':user_id', $user_id);
    $stmt->bindParam(':username', $username);
    $stmt->bindParam(':email', $email);
    $stmt->bindParam(':password', $hashedPassword);
    
    if ($stmt->execute()) {
        // 회원가입 성공 응답
        echo json_encode([
            'success' => true,
            'message' => '회원가입에 성공했습니다.'
        ]);
    } else {
        throw new Exception('회원가입 중 오류가 발생했습니다.');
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
