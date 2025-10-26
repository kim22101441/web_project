<?php
// 데이터베이스 연결 설정
class Database {
    // 데이터베이스 연결 정보 (사용자 정의 가능)
    private $servername = 'localhost';
    private $username = 'intro';
    private $password = 'openmind1!';
    private $dbname = 'intro';
    private $conn;

    public function getConnection() {
        $this->conn = null;
        
        try {
            $this->conn = new PDO(
                "mysql:host=" . $this->servername . ";dbname=" . $this->dbname . ";charset=utf8mb4",
                $this->username,
                $this->password,
                array(
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4",
                    PDO::ATTR_PERSISTENT => true, // 연결 지속성 활성화
                    PDO::ATTR_EMULATE_PREPARES => false, // 네이티브 prepared statements 사용
                    PDO::MYSQL_ATTR_USE_BUFFERED_QUERY => true // 버퍼링된 쿼리 사용
                )
            );
        } catch(PDOException $exception) {
            error_log("Connection error: " . $exception->getMessage());
            throw new Exception("데이터베이스 연결에 실패했습니다.");
        }
        
        return $this->conn;
    }
}
?>
