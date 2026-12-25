package main

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math/big"
	"net"
	"net/http"
	"net/url"
	"os"
	"slices"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

type Server struct {
	files    map[string]string
	playlist []bundledTrack
	db       *sql.DB
	mu       sync.Mutex
	rooms    map[string]*room
}

func newServer(dbPath string) (*Server, error) {
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`PRAGMA journal_mode=WAL;
	PRAGMA busy_timeout=5000;
	CREATE TABLE IF NOT EXISTS games (code TEXT PRIMARY KEY, state BLOB NOT NULL);
	CREATE TABLE IF NOT EXISTS media (hash TEXT PRIMARY KEY, mime TEXT NOT NULL, content BLOB NOT NULL);`)
	if err != nil {
		db.Close()
		return nil, err
	}
	return &Server{db: db, rooms: map[string]*room{}}, nil
}

func randomID(size int) string {
	b := make([]byte, size)
	rand.Read(b)
	return hex.EncodeToString(b)
}
func respond(w http.ResponseWriter, data any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(data)
}
func fail(w http.ResponseWriter, err error) {
	log.Print(err)
	http.Error(w, "Помилка збереження гри", 500)
}
func (s *Server) create(w http.ResponseWriter, r *http.Request) {
	g := Game{Host: randomID(32), Phase: lobby}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&g.Quiz) != nil {
		http.Error(w, "Некоректні дані гри", 400)
		return
	}
	if err := g.Quiz.validate(); err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	if g.Quiz.Mode == "music" {
		if err := s.checkAudio(g.Quiz.Songs); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
	}
	for _, round := range g.Quiz.Rounds {
		for _, cat := range round {
			slices.SortFunc(cat.Questions, func(a, b Question) int { return a.Value - b.Value })
		}
	}
	data, _ := json.Marshal(g)
	for range 20 {
		n, err := rand.Int(rand.Reader, big.NewInt(900000))
		if err != nil {
			fail(w, err)
			return
		}
		code := fmt.Sprint(100000 + n.Int64())
		result, err := s.db.Exec("INSERT OR IGNORE INTO games VALUES(?,?)", code, data)
		if err != nil {
			fail(w, err)
			return
		}
		if rows, _ := result.RowsAffected(); rows == 1 {
			respond(w, map[string]string{"code": code, "token": g.Host})
			return
		}
	}
	http.Error(w, "Спробуйте ще раз", 503)
}

func (s *Server) load(code string) (*room, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if rm := s.rooms[code]; rm != nil {
		return rm, nil
	}
	var data []byte
	if err := s.db.QueryRow("SELECT state FROM games WHERE code=?", code).Scan(&data); err != nil {
		return nil, err
	}
	rm := &room{db: s.db, code: code, clients: make(map[*client]bool)}
	if err := json.Unmarshal(data, &rm.game); err != nil {
		return nil, err
	}
	if rm.game.Quiz.Mode == "music" {
		rm.game.upgradePlaylist()
	} else if rm.game.Stake > 0 && (rm.game.Phase == reading || rm.game.Phase == buzzing) {
		// Older rooms waited for the solo player to buzz after setting the stake.
		rm.game.advance(judging)
	}
	s.rooms[code] = rm
	return rm, nil
}
func (s *Server) join(w http.ResponseWriter, r *http.Request) {
	var input struct{ Name string }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&input) != nil {
		http.Error(w, "Укажіть ім’я", 400)
		return
	}
	rm, err := s.load(r.PathValue("code"))
	if errors.Is(err, sql.ErrNoRows) {
		http.Error(w, "Гру не знайдено. Перевірте код гри.", 404)
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	rm.mu.Lock()
	defer rm.mu.Unlock()
	next := rm.game
	p, err := next.join(input.Name)
	if err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	if err := rm.commit(next); err != nil {
		fail(w, err)
		return
	}
	respond(w, map[string]string{"code": rm.code, "token": p.Token})
}
func (s *Server) upload(w http.ResponseWriter, r *http.Request) {
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 5<<20))
	if err != nil {
		http.Error(w, "Максимальний розмір файлу — 5 МБ", 413)
		return
	}
	mime := http.DetectContentType(b)
	switch mime {
	case "image/gif", "image/jpeg", "image/webp", "image/png":
	default:
		http.Error(w, "Виберіть PNG, JPEG, WebP або GIF", 400)
		return
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(b))
	if _, err := s.db.Exec("INSERT OR IGNORE INTO media VALUES(?,?,?)", hash, mime, b); err != nil {
		fail(w, err)
		return
	}
	respond(w, map[string]string{"image": "/api/images/" + hash})
}
func (s *Server) image(w http.ResponseWriter, r *http.Request) {
	var b []byte
	var mime string
	if s.db.QueryRow("SELECT mime,content FROM media WHERE hash=? AND mime LIKE 'image/%'", r.PathValue("hash")).Scan(&mime, &b) != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Cache-Control", "private, max-age=86400")
	w.Write(b)
}

func localIP() string {
	addrs, _ := net.InterfaceAddrs()
	for _, addr := range addrs {
		if n, ok := addr.(*net.IPNet); ok && n.IP.To4() != nil && n.IP.IsPrivate() {
			return n.IP.String()
		}
	}
	return ""
}
func (s *Server) routes(static string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/rooms", s.create)
	mux.HandleFunc("POST /api/rooms/{code}/join", s.join)
	mux.HandleFunc("GET /api/rooms/{code}/ws", s.socket)
	mux.HandleFunc("POST /api/images", s.upload)
	mux.HandleFunc("GET /api/images/{hash}", s.image)
	mux.HandleFunc("GET /api/playlist", func(w http.ResponseWriter, r *http.Request) { respond(w, s.playlist) })
	mux.HandleFunc("POST /api/audio", s.uploadAudio)
	mux.HandleFunc("GET /api/audio/{hash}", s.audio)
	mux.HandleFunc("GET /api/network", func(w http.ResponseWriter, r *http.Request) {
		ip, _, _ := net.SplitHostPort(r.RemoteAddr)
		if net.ParseIP(ip).IsLoopback() {
			respond(w, map[string]string{"ip": localIP()})
		} else {
			respond(w, map[string]string{})
		}
	})
	mux.Handle("GET /", http.FileServer(http.Dir(static)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if origin := r.Header.Get("Origin"); origin != "" && r.Method == "POST" {
			u, err := url.Parse(origin)
			if err != nil || u.Host != r.Host {
				http.Error(w, "Forbidden", 403)
				return
			}
		}
		mux.ServeHTTP(w, r)
	})
}
func listenAddr() string {
	if addr := os.Getenv("HTTP_ADDR"); addr != "" {
		return addr
	}
	if port := os.Getenv("PORT"); port != "" {
		return net.JoinHostPort("0.0.0.0", port)
	}
	return ":8080"
}

func main() {
	addr := listenAddr()
	path := os.Getenv("DB_PATH")
	if path == "" {
		path = "quiz.sqlite"
	}
	s, err := newServer(path)
	if err != nil {
		log.Fatal(err)
	}
	defer s.db.Close()
	if err := s.indexPlaylist("../StashQuiz Music"); err != nil {
		log.Fatal(err)
	}
	_, port, _ := net.SplitHostPort(addr)
	log.Printf("Quiz server http://localhost:%s (LAN http://%s:%s)", port, localIP(), port)
	srv := http.Server{Addr: addr, Handler: s.routes("../web/dist"), ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(srv.ListenAndServe())
}
