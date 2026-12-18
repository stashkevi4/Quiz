package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"
)

func setupGame(rounds int) *Game {
	g := &Game{Host: "secret", Phase: lobby, Players: []Player{{ID: "a", Name: "A", Token: "a-secret"}, {ID: "b", Name: "B", Token: "b-secret"}}}
	for range rounds {
		g.Quiz.Rounds = append(g.Quiz.Rounds, []Category{{Name: "Animals", Questions: []Question{{Value: 600, Text: "Animal?", Answer: "Beaver"}}}})
	}
	g.Quiz.Topic = "Space"
	g.Quiz.Final = Question{Text: "Which moon?", Answer: "Europa"}
	return g
}

var startTime = time.Unix(12345, 0)

func step(t *testing.T, g *Game, id string, a Action, now time.Time) {
	t.Helper()
	a.Turn = g.Turn
	if err := g.act(id, a, now); err != nil {
		t.Fatalf("%s %s in %s: %v", id, a.Type, g.Phase, err)
	}
}
func deny(t *testing.T, g *Game, id string, a Action) {
	t.Helper()
	a.Turn = g.Turn
	if g.act(id, a, startTime) == nil {
		t.Fatalf("accepted %s by %s", a.Type, id)
	}
}
func host(t *testing.T, g *Game, action string) {
	t.Helper()
	step(t, g, "host", Action{Type: action}, startTime)
}
func TestBuzzerAndTurn(t *testing.T) {
	g := setupGame(1)
	deny(t, g, "a", Action{Type: "start", Player: "b"})
	step(t, g, "host", Action{Type: "start", Player: "a"}, startTime)
	g.Surprises = nil // exercise an ordinary clue on this one-cell fixture
	if g.snapshot("b", nil).Categories[0].Name != "" {
		t.Fatal("unrevealed category visible")
	}
	deny(t, g, "a", Action{Type: "pick"})
	host(t, g, "reveal")
	deny(t, g, "b", Action{Type: "pick"})
	step(t, g, "a", Action{Type: "pick"}, startTime)
	if g.snapshot("host", nil).Question.Answer != "Beaver" || g.snapshot("a", nil).Question.Answer != "" {
		t.Fatal("answer visibility")
	}
	deny(t, g, "b", Action{Type: "timer"})
	deny(t, g, "a", Action{Type: "buzz"})
	host(t, g, "timer")
	epoch := g.Turn
	step(t, g, "a", Action{Type: "buzz"}, startTime.Add(2*time.Second))
	step(t, g, "b", Action{Type: "buzz"}, startTime.Add(3371*time.Millisecond))
	if g.Buzzes[0].ID != "a" || g.Buzzes[1].Delay != 1371 {
		t.Fatalf("wrong buzz order or timing: %v", g.Buzzes)
	}
	deny(t, g, "b", Action{Type: "buzz"})
	deny(t, g, "a", Action{Type: "judge", Correct: true})
	retry := startTime.Add(45 * time.Second)
	step(t, g, "host", Action{Type: "judge"}, retry)
	if g.Players[0].Score != -600 || g.Phase != buzzing || g.Deadline != retry.Add(30*time.Second).UnixMilli() {
		t.Fatal("wrong score or retry timer")
	}
	deny(t, g, "a", Action{Type: "buzz"})
	if g.act("b", Action{Type: "buzz", Turn: epoch}, retry) == nil {
		t.Fatal("stale buzz in retry window")
	}
	step(t, g, "b", Action{Type: "buzz"}, retry)
	step(t, g, "host", Action{Type: "judge", Correct: true}, retry)
	if g.Phase != solution || g.Chooser != "b" || g.Players[1].Score != 600 {
		t.Fatal("winner must get credit and choose next")
	}
	host(t, g, "back")
	deny(t, g, "b", Action{Type: "pick"})
}
func TestThreeRoundsTimeoutAndNoWinner(t *testing.T) {
	g := setupGame(3)
	step(t, g, "host", Action{Type: "start", Player: "b"}, startTime)
	g.Surprises = nil // isolate normal retries from the solo rule
	for i := range 3 {
		if g.Round != i || g.Phase != revealing || g.Revealed != 0 {
			t.Fatal("round transition")
		}
		host(t, g, "reveal")
		deny(t, g, "host", Action{Type: "next"})
		host(t, g, "pick")
		host(t, g, "timer")
		if i == 0 {
			if g.expire(startTime.Add(29999 * time.Millisecond)) {
				t.Fatal("early timeout")
			}
			end := startTime.Add(30 * time.Second)
			if g.act("a", Action{Type: "buzz", Turn: g.Turn}, end) == nil || !g.expire(end) {
				t.Fatal("deadline must be exclusive")
			}
		} else {
			for _, id := range []string{"a", "b"} {
				step(t, g, id, Action{Type: "buzz"}, startTime)
				host(t, g, "judge")
			}
		}
		if g.Phase != solution || g.Chooser != "b" {
			t.Fatal("chooser changed without a winner")
		}
		if g.Players[0].Score != []int{0, -1200, -3000}[i] {
			t.Fatal("score floor or penalty error")
		}
		host(t, g, "next")
	}
	if g.Phase != betting {
		t.Fatal("missing final")
	}
}
func TestPrivateBetsAndGrading(t *testing.T) {
	g := setupGame(1)
	g.Players[0].Score = -2200
	g.Players[1].Score = 600
	g.Players = append(g.Players, Player{ID: "c"})
	step(t, g, "host", Action{Type: "start", Player: "a"}, startTime)
	host(t, g, "reveal")
	step(t, g, "host", Action{Type: "next", Force: true}, startTime)
	if g.Players[0].Score != 1 || g.Players[2].Score != 1 || g.snapshot("a", nil).Question != nil {
		t.Fatal("final setup")
	}
	deny(t, g, "a", Action{Type: "bet", Bet: 1001})
	deny(t, g, "b", Action{Type: "bet", Bet: 601})
	deny(t, g, "c", Action{Type: "bet", Bet: 0})
	step(t, g, "a", Action{Type: "bet", Bet: 1000}, startTime)
	deny(t, g, "a", Action{Type: "bet", Bet: 1})
	step(t, g, "b", Action{Type: "bet", Bet: 600}, startTime)
	deny(t, g, "host", Action{Type: "question"})
	step(t, g, "c", Action{Type: "bet", Bet: 1000}, startTime)
	host(t, g, "question")
	step(t, g, "a", Action{Type: "write", Answer: "Europa"}, startTime)
	step(t, g, "b", Action{Type: "write", Answer: "Europe"}, startTime)
	deny(t, g, "host", Action{Type: "close"})
	step(t, g, "host", Action{Type: "close", Force: true}, startTime)
	if g.snapshot("host", nil).Players[0].Response != "Europa" {
		t.Fatal("missing host response")
	}
	step(t, g, "host", Action{Type: "grade", Player: "a", Correct: true}, startTime)
	deny(t, g, "host", Action{Type: "results"})
	step(t, g, "host", Action{Type: "grade", Player: "b", Correct: true}, startTime)
	v := g.snapshot("b", nil)
	if v.Players[0].Response != "" || v.Players[0].Bet != 0 || v.Players[1].Correct != nil || v.Question.Answer != "" {
		t.Fatal("leaked private final data")
	}
	host(t, g, "results")
	if g.Players[0].Score != 1001 || g.Players[1].Score != 1200 || g.Players[2].Score != -999 {
		t.Fatal("bad final scores")
	}
	deny(t, g, "host", Action{Type: "results"})
	if g.snapshot("b", nil).Players[0].Response != "Europa" {
		t.Fatal("answers not revealed")
	}
	host(t, g, "again")
	if g.Phase != lobby || g.Players[0].Score != 0 || g.Players[0].Reset || g.Players[0].Bet != 0 {
		t.Fatal("replay did not reset game")
	}
}
func TestQuizValidation(t *testing.T) {
	for i := 0; i <= 4; i++ {
		g := setupGame(i)
		if (g.Quiz.validate() == nil) != (i >= 1 && i <= 3) {
			t.Fatalf("wrong round limit for %d", i)
		}
	}
	q := setupGame(1).Quiz
	q.Rounds[0][0].Questions[0].Image = "https://example.com/tracker"
	if q.validate() == nil {
		t.Fatal("non-local image URL accepted")
	}
}
func TestDatabaseRecovery(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.sqlite")
	s, err := newServer(path)
	if err != nil {
		t.Fatal(err)
	}
	mux := s.routes(t.TempDir())
	post := func(path string, data any) map[string]string {
		t.Helper()
		b, _ := json.Marshal(data)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(http.MethodPost, path, bytes.NewReader(b)))
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
		var reply map[string]string
		if err := json.Unmarshal(w.Body.Bytes(), &reply); err != nil {
			t.Fatal(err)
		}
		return reply
	}
	ticket := post("/api/rooms", setupGame(1).Quiz)
	code := ticket["code"]
	joined := post("/api/rooms/"+code+"/join", map[string]string{"name": "Соломія"})
	rm, err := s.load(code)
	if err != nil {
		t.Fatal(err)
	}
	rm.handle(&client{id: "host"}, Action{Type: "start", Player: rm.game.Players[0].ID}, time.Now())
	if err := s.db.Close(); err != nil {
		t.Fatal(err)
	}
	s, err = newServer(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	rm, err = s.load(code)
	if err != nil {
		t.Fatal(err)
	}
	if rm.game.Host != ticket["token"] || rm.game.Players[0].Token != joined["token"] || rm.game.Phase != revealing {
		t.Fatal("room did not survive restart")
	}
	if len(rm.game.Surprises) != 1 || rm.game.Surprises[0] != (spot{}) || rm.game.Maximum != 600 {
		t.Fatal("lost surprise selection after restart")
	}
	if rm.attach(&client{}, "invalid") {
		t.Fatal("invalid token accepted")
	}
}

func TestSurpriseSelection(t *testing.T) {
	for rounds := 1; rounds <= 3; rounds++ {
		g := setupGame(rounds)
		for r := range g.Quiz.Rounds {
			g.Quiz.Rounds[r] = append(g.Quiz.Rounds[r], Category{Name: "Two", Questions: []Question{{Value: 25}, {Value: 700}, {Value: 100}}})
		}
		for range 20 {
			seen := make(map[spot]bool)
			boards := make(map[int]bool)
			for _, p := range g.Quiz.surprises() {
				if seen[p] {
					t.Fatal("duplicate surprise")
				}
				_ = g.Quiz.Rounds[p.Round][p.Category].Questions[p.Index]
				seen[p] = true
				boards[p.Round] = true
			}
			if len(seen) != 3 || len(boards) != rounds {
				t.Fatal("wrong count or distribution")
			}
		}
	}
	if len(setupGame(1).Quiz.surprises()) != 1 {
		t.Fatal("tiny board should not generate phantom questions")
	}
}

func TestSurprisePrivacyAndScoring(t *testing.T) {
	g := setupGame(2)
	g.Quiz.Rounds[0][0].Questions = append(g.Quiz.Rounds[0][0].Questions, Question{Value: 975, Text: "Secret", Answer: "Private", Image: "/pictures/flag.svg"})
	g.Players[0].Score = -200
	step(t, g, "host", Action{Type: "start", Player: "a"}, startTime)
	host(t, g, "reveal")
	host(t, g, "pick")
	if g.Phase != pricing {
		t.Fatal("expected surprise before reveal")
	}
	for _, id := range []string{"a", "b", "host"} {
		v := g.snapshot(id, nil)
		if v.Question != nil || !v.Surprise || v.Maximum != 975 || v.Buzzes != nil {
			t.Fatalf("bad pricing snapshot for %s: %+v", id, v)
		}
	}
	deny(t, g, "b", Action{Type: "price", Bet: 42})
	deny(t, g, "host", Action{Type: "price", Bet: 42})
	deny(t, g, "host", Action{Type: "timer"})
	deny(t, g, "a", Action{Type: "buzz"})
	for _, bad := range []int{-1, 0, 976} {
		deny(t, g, "a", Action{Type: "price", Bet: bad})
	}
	step(t, g, "a", Action{Type: "price", Bet: 975}, startTime)
	if g.Phase != reading || g.snapshot("a", nil).Question.Value != 975 || g.snapshot("b", nil).Question.Answer != "" {
		t.Fatal("wrong stake or answer visibility")
	}
	deny(t, g, "a", Action{Type: "price", Bet: 1})
	deny(t, g, "a", Action{Type: "buzz"})
	host(t, g, "timer")
	deny(t, g, "b", Action{Type: "buzz"})
	step(t, g, "a", Action{Type: "buzz"}, startTime)
	deny(t, g, "b", Action{Type: "buzz"})
	host(t, g, "judge")
	if g.Phase != solution || g.player("a").Score != -1175 || g.Chooser != "a" {
		t.Fatal("wrong surprise must lose stake and end")
	}
	deny(t, g, "b", Action{Type: "buzz"})
	host(t, g, "back")
	step(t, g, "a", Action{Type: "pick", Index: 1}, startTime)
	step(t, g, "a", Action{Type: "price", Bet: 1}, startTime)
	host(t, g, "timer")
	step(t, g, "a", Action{Type: "buzz"}, startTime)
	step(t, g, "host", Action{Type: "judge", Correct: true}, startTime)
	if g.player("a").Score != -1174 || g.Stake != 1 {
		t.Fatal("mispriced second surprise")
	}
	host(t, g, "next")
	host(t, g, "reveal")
	if g.snapshot("b", nil).Categories[0].Tiles[0].Value != 1575 {
		t.Fatal("later round must exceed max printed value regardless of prior bets")
	}
	host(t, g, "pick")
	deny(t, g, "a", Action{Type: "price", Bet: 1576})
	step(t, g, "a", Action{Type: "price", Bet: 1575}, startTime)
	host(t, g, "timer")
	if !g.expire(startTime.Add(window)) || g.expire(startTime.Add(window)) || g.player("a").Score != -2749 {
		t.Fatal("surprise timeout must charge exactly once")
	}
	host(t, g, "next")
	if g.Phase != betting || g.player("a").Score != 1 || g.player("a").Bet != 0 {
		t.Fatal("stake leaked into final")
	}
}

func TestSkipUnpricedSurprise(t *testing.T) {
	g := setupGame(1)
	step(t, g, "host", Action{Type: "start", Player: "a"}, startTime)
	host(t, g, "reveal")
	host(t, g, "pick")
	host(t, g, "skip")
	if g.Phase != board || !g.complete() || g.snapshot("a", nil).Question != nil || g.player("a").Score != 0 {
		t.Fatal("unpriced skip exposed a clue or changed scores")
	}
	host(t, g, "next")
}
