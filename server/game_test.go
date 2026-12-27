package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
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
func TestCategoryIntroductions(t *testing.T) {
	g := setupGame(1)
	first := &g.Quiz.Rounds[0][0]
	first.Description = strings.Repeat("ї", 321)
	if g.Quiz.validate() == nil {
		t.Fatal("oversized description accepted")
	}
	first.Description = strings.Repeat("ї", 320)
	if err := g.Quiz.validate(); err != nil {
		t.Fatal(err)
	}
	first.Description = "Хто тут живе?"
	g.Quiz.Rounds[0] = append(g.Quiz.Rounds[0], Category{
		Name: "Music", Description: "Упізнайте пісню.", Questions: []Question{{Value: 200, Text: "Song?", Answer: "Song"}},
	})
	step(t, g, "host", Action{Type: "start", Player: "a"}, startTime)
	host(t, g, "reveal")
	columns := g.snapshot("host", nil).Categories
	if columns[0].Description != first.Description || columns[1].Description != "" {
		t.Fatal("host should only see revealed introductions")
	}
	deny(t, g, "host", Action{Type: "beginBoard"})
	host(t, g, "reveal")
	if g.snapshot("a", nil).Categories[0].Description != "" || g.snapshot("host", nil).Categories[1].Description == "" {
		t.Fatal("only the host should receive the script")
	}
	deny(t, g, "host", Action{Type: "reveal"})
	deny(t, g, "a", Action{Type: "beginBoard"})
	deny(t, g, "a", Action{Type: "pick"})
	host(t, g, "beginBoard")
	step(t, g, "a", Action{Type: "pick"}, startTime)
}

func TestBuzzerAndTurn(t *testing.T) {
	g := setupGame(1)
	g.Quiz.Rounds[0][0].Questions[0].Hint = "Builds dams"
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
	if g.snapshot("host", nil).Question.Hint != "Builds dams" || g.snapshot("a", nil).Question.Hint != "" {
		t.Fatal("host hint visibility")
	}
	deny(t, g, "b", Action{Type: "open"})
	deny(t, g, "a", Action{Type: "buzz"})
	host(t, g, "open")
	epoch := g.Turn
	step(t, g, "a", Action{Type: "buzz"}, startTime.Add(time.Hour+2*time.Second))
	step(t, g, "b", Action{Type: "buzz"}, startTime.Add(time.Hour+3371*time.Millisecond))
	if g.Buzzes[0].ID != "a" || g.Buzzes[1].Delay != 1371 {
		t.Fatalf("wrong buzz order or timing: %v", g.Buzzes)
	}
	deny(t, g, "b", Action{Type: "buzz"})
	deny(t, g, "a", Action{Type: "judge", Correct: true})
	deny(t, g, "host", Action{Type: "skip"})
	retry := startTime.Add(2 * time.Hour)
	step(t, g, "host", Action{Type: "judge"}, retry)
	if g.Players[0].Score != -600 || g.Phase != buzzing || g.Buzzes != nil || g.First != 0 {
		t.Fatal("wrong score or buzzer failed to reopen")
	}
	deny(t, g, "a", Action{Type: "buzz"})
	if g.act("b", Action{Type: "buzz", Turn: epoch}, retry) == nil {
		t.Fatal("stale buzz in retry window")
	}
	step(t, g, "b", Action{Type: "buzz"}, retry.Add(time.Hour))
	step(t, g, "host", Action{Type: "judge", Correct: true}, retry.Add(time.Hour+time.Minute))
	if q := g.snapshot("b", nil).Question; q.Hint != "" || q.Answer != "Beaver" {
		t.Fatal("solution should reveal the answer without host notes")
	}
	if g.Phase != solution || g.Chooser != "b" || g.Players[1].Score != 600 {
		t.Fatal("winner must get credit and choose next")
	}
	host(t, g, "back")
	deny(t, g, "b", Action{Type: "pick"})
}
func TestThreeRoundsHostCloseAndNoWinner(t *testing.T) {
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
		host(t, g, "open")
		if i == 0 {
			deny(t, g, "a", Action{Type: "skip"})
			step(t, g, "host", Action{Type: "skip"}, startTime.Add(time.Hour))
			deny(t, g, "a", Action{Type: "buzz"})
			if g.Outcome != "unanswered" || g.snapshot("a", nil).Question.Answer != "Beaver" {
				t.Fatal("host must be able to close and reveal the unanswered clue")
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
	deny(t, g, "host", Action{Type: "open"})
	deny(t, g, "a", Action{Type: "buzz"})
	for _, bad := range []int{-1, 0, 976} {
		deny(t, g, "a", Action{Type: "price", Bet: bad})
	}
	step(t, g, "a", Action{Type: "price", Bet: 975}, startTime)
	if g.Phase != judging || len(g.Buzzes) != 0 || g.snapshot("a", nil).Question.Value != 975 || g.snapshot("b", nil).Question.Answer != "" {
		t.Fatal("wrong stake or answer visibility")
	}
	deny(t, g, "a", Action{Type: "price", Bet: 1})
	deny(t, g, "a", Action{Type: "buzz"})
	deny(t, g, "host", Action{Type: "open"})
	deny(t, g, "host", Action{Type: "cancelBuzz", Player: "a"})
	deny(t, g, "b", Action{Type: "buzz"})
	host(t, g, "judge")
	if g.Phase != solution || g.player("a").Score != -1175 || g.Chooser != "a" {
		t.Fatal("wrong surprise must lose stake and end")
	}
	deny(t, g, "b", Action{Type: "buzz"})
	host(t, g, "back")
	step(t, g, "a", Action{Type: "pick", Index: 1}, startTime)
	step(t, g, "a", Action{Type: "price", Bet: 1}, startTime)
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
	step(t, g, "host", Action{Type: "skip"}, startTime.Add(time.Hour))
	if g.Outcome != "skipped" || g.player("a").Score != -1174 {
		t.Fatal("closing an unanswered surprise should not charge a stake")
	}
	host(t, g, "next")
	if g.Phase != betting || g.player("a").Score != 1 || g.player("a").Bet != 0 {
		t.Fatal("stake leaked into final")
	}
}

func TestCancelPick(t *testing.T) {
	g := setupGame(1)
	step(t, g, "host", Action{Type: "start", Player: "a"}, startTime)
	host(t, g, "reveal")
	for _, priced := range []bool{false, true} {
		step(t, g, "a", Action{Type: "pick"}, startTime)
		if g.Phase != pricing {
			t.Fatal("the same tile should remain a surprise")
		}
		if priced {
			step(t, g, "a", Action{Type: "price", Bet: 600}, startTime)
		}
		deny(t, g, "a", Action{Type: "cancelPick"})
		turn := g.Turn
		host(t, g, "cancelPick")
		if g.Phase != board || g.complete() || g.Stake != 0 || g.Chooser != "a" || g.player("a").Score != 0 || g.Turn == turn {
			t.Fatal("undo should restore the original board and chooser")
		}
	}
}

func TestCancelBuzz(t *testing.T) {
	g := setupGame(1)
	step(t, g, "host", Action{Type: "start", Player: "a"}, startTime)
	g.Surprises = nil
	host(t, g, "reveal")
	host(t, g, "pick")
	host(t, g, "open")
	step(t, g, "a", Action{Type: "buzz"}, startTime)
	host(t, g, "judge")
	deny(t, g, "host", Action{Type: "cancelPick"})
	step(t, g, "b", Action{Type: "buzz"}, startTime)
	cancel := Action{Type: "cancelBuzz", Player: "b"}
	deny(t, g, "a", cancel)
	deny(t, g, "host", Action{Type: "cancelBuzz", Player: "a"})
	turn := g.Turn
	step(t, g, "host", cancel, startTime)
	if g.Phase != buzzing || g.Buzzes != nil || g.First != 0 || g.player("a").Score != -600 || g.player("b").Score != 0 {
		t.Fatal("cancel must reset timing and preserve scores")
	}
	deny(t, g, "a", Action{Type: "buzz"})
	step(t, g, "b", Action{Type: "buzz"}, startTime)
	if g.act("host", Action{Type: "judge", Turn: turn}, startTime) == nil {
		t.Fatal("accepted stale verdict")
	}
	host(t, g, "judge")
	deny(t, g, "host", cancel)
	deny(t, g, "host", Action{Type: "cancelPick"})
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

func TestHolidaySecondRoundScores(t *testing.T) {
	g := setupGame(2)
	g.Quiz.Theme = "christmas"
	g.Quiz.Rounds[0][0].Questions[0].Value = 1000
	g.Quiz.Rounds[1][0].Questions = []Question{
		{Value: 300, Text: "Film?", Answer: "Answer"},
		{Value: 900, Text: "Year?", Answer: "Answer", Image: "/pictures/greeting-c.png"},
		{Value: 1500, Text: "Game?", Answer: "Answer"},
	}
	if err := g.Quiz.validate(); err != nil {
		t.Fatal(err)
	}
	step(t, g, "host", Action{Type: "start", Player: "a"}, startTime)
	g.Surprises = []spot{{1, 0, 1}}
	host(t, g, "reveal")
	step(t, g, "host", Action{Type: "next", Force: true}, startTime)
	host(t, g, "reveal")
	tiles := g.snapshot("a", nil).Categories[0].Tiles
	if g.Maximum != 1500 || tiles[0].Value != 300 || tiles[1].Value != 900 || !tiles[1].Image || tiles[2].Value != 1500 {
		t.Fatal("holiday board prices should not include a previous-board offset", tiles)
	}
	host(t, g, "pick")
	host(t, g, "open")
	step(t, g, "a", Action{Type: "buzz"}, startTime)
	step(t, g, "host", Action{Type: "judge", Correct: true}, startTime)
	if g.player("a").Score != 300 {
		t.Fatal("incorrect credit")
	}
	host(t, g, "back")
	step(t, g, "a", Action{Type: "pick", Index: 1}, startTime)
	deny(t, g, "a", Action{Type: "price", Bet: 1501})
	step(t, g, "a", Action{Type: "price", Bet: 1500}, startTime)
	host(t, g, "judge")
	if g.player("a").Score != -1200 {
		t.Fatal("incorrect holiday stake")
	}
}
