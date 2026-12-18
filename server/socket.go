package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"slices"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type room struct {
	mu      sync.Mutex
	db      *sql.DB
	code    string
	game    Game
	clients map[*client]bool
	timer   *time.Timer
}
type client struct {
	conn *websocket.Conn
	id   string
	out  chan any
	done chan struct{}
}

func (c *client) send(msg any) {
	select {
	case c.out <- msg:
	default:
		// Slow clients reconnect and get a fresh view without blocking a buzz.
		c.conn.Close()
	}
}
func (c *client) writer() {
	tick := time.NewTicker(20 * time.Second)
	defer tick.Stop()
	defer c.conn.Close()
	for {
		select {
		case <-c.done:
			return
		case <-tick.C:
			if c.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(5*time.Second)) != nil {
				return
			}
		case v := <-c.out:
			c.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := c.conn.WriteJSON(v); err != nil {
				return
			}
		}
	}
}

func (rm *room) broadcast() {
	online := map[string]bool{}
	for c := range rm.clients {
		online[c.id] = true
	}
	for c := range rm.clients {
		if c.id != "host" && rm.game.player(c.id) == nil {
			c.send(map[string]string{"fatal": "Ведучий видалив вас із гри"})
			continue
		}
		c.send(rm.game.snapshot(c.id, online))
	}
}

// Room mutations are serialized. The question set is immutable and only the
// small mutable slices need copying to keep failed writes out of live state.
func (rm *room) commit(next Game) error {
	data, err := json.Marshal(next)
	if err != nil {
		return err
	}
	if _, err = rm.db.Exec("UPDATE games SET state=? WHERE code=?", data, rm.code); err != nil {
		return err
	}
	rm.game = next
	rm.schedule()
	rm.broadcast()
	return nil
}
func (rm *room) schedule() {
	if rm.timer != nil {
		rm.timer.Stop()
		rm.timer = nil
	}
	if rm.game.Phase == buzzing {
		delay := time.Until(time.UnixMilli(rm.game.Deadline))
		rm.timer = time.AfterFunc(max(delay, time.Millisecond), rm.timeout)
	}
}
func (rm *room) timeout() {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	next := rm.game
	if !next.expire(time.Now()) {
		rm.schedule()
		return
	}
	if err := rm.commit(next); err != nil {
		log.Print(err)
		rm.timer = time.AfterFunc(time.Second, rm.timeout)
	}
}
func (rm *room) handle(c *client, a Action, received time.Time) {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	g := rm.game
	if !g.expire(received) {
		g.Players = slices.Clone(g.Players)
		g.Buzzes = slices.Clone(g.Buzzes)
		g.Attempted = slices.Clone(g.Attempted)
		if a.Type == "pick" {
			g.Used = slices.Clone(g.Used)
			for i := range g.Used {
				g.Used[i] = slices.Clone(g.Used[i])
			}
		}
		if err := g.act(c.id, a, received); err != nil {
			c.send(map[string]string{"error": err.Error()})
			return
		}
	}
	if err := rm.commit(g); err != nil {
		log.Print(err)
		c.send(map[string]string{"error": "Не вдалося зберегти дію"})
	}
}
func (rm *room) attach(c *client, token string) bool {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	if token == rm.game.Host {
		c.id = "host"
	} else {
		for _, p := range rm.game.Players {
			if p.Token == token {
				c.id = p.ID
				break
			}
		}
	}
	if c.id == "" {
		return false
	}
	rm.clients[c] = true
	if rm.timer == nil {
		rm.schedule()
	}
	rm.broadcast()
	return true
}

var upgrader = websocket.Upgrader{HandshakeTimeout: 5 * time.Second}

func (s *Server) socket(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()
	conn.SetReadLimit(4096)
	conn.SetReadDeadline(time.Now().Add(10 * time.Second))
	var auth struct{ Token string }
	if conn.ReadJSON(&auth) != nil || auth.Token == "" {
		return
	}
	rm, err := s.load(r.PathValue("code"))
	c := &client{conn: conn, out: make(chan any, 32), done: make(chan struct{})}
	if err != nil || !rm.attach(c, auth.Token) {
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			log.Print(err)
			return
		}
		conn.WriteJSON(map[string]string{"fatal": "Сеанс гри не знайдено"})
		return
	}
	defer func() {
		rm.mu.Lock()
		delete(rm.clients, c)
		close(c.done)
		rm.broadcast()
		rm.mu.Unlock()
	}()
	go c.writer()
	extend := func(string) error { return conn.SetReadDeadline(time.Now().Add(60 * time.Second)) }
	extend("")
	conn.SetPongHandler(extend)
	for {
		var a Action
		if conn.ReadJSON(&a) != nil {
			return
		}
		rm.handle(c, a, time.Now())
	}
}
