package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func musicGame(n int) *Game {
	g := setupGame(0)
	g.Quiz = Quiz{Mode: "music"}
	key := strings.Repeat("a", 64)
	for range n {
		g.Quiz.Songs = append(g.Quiz.Songs, Song{Title: "Private song", Clips: []string{key, key, key}})
	}
	return g
}
func hint(t *testing.T, g *Game, i int) {
	t.Helper()
	step(t, g, "host", Action{Type: "play", Index: i}, startTime)
}
func TestMusicFlow(t *testing.T) {
	g := musicGame(5)
	if err := g.Quiz.validate(); err != nil {
		t.Fatal(err)
	}
	deny(t, g, "a", Action{Type: "start"})
	host(t, g, "start")
	deny(t, g, "a", Action{Type: "buzz"})
	deny(t, g, "a", Action{Type: "play", Index: 1})
	deny(t, g, "host", Action{Type: "play", Index: 2})
	deny(t, g, "host", Action{Type: "play", Index: 4})
	hint(t, g, 1)
	for _, phase := range []string{listening, judging} {
		if g.Phase != phase {
			t.Fatal(g.Phase)
		}
		v := g.snapshot("a", nil)
		data, _ := json.Marshal(v)
		if strings.Contains(string(data), "Private song") || strings.Contains(string(data), "clips") || v.Music.Points != 2 || v.Total != 5 {
			t.Fatal(string(data))
		}
		if phase == listening {
			step(t, g, "a", Action{Type: "buzz"}, startTime.Add(250*time.Millisecond))
		}
	}
	step(t, g, "b", Action{Type: "buzz"}, startTime.Add(262*time.Millisecond))
	if g.Buzzes[1].Delay != 12 || *g.snapshot("host", nil).Music.Reaction != 250 {
		t.Fatal("incorrect timing")
	}
	deny(t, g, "host", Action{Type: "judge", Player: "b", Correct: true})
	deny(t, g, "a", Action{Type: "buzz"})
	hint(t, g, 1)
	if g.Phase != judging || g.Music.Sequence != 2 {
		t.Fatal("replay cleared winner")
	}
	step(t, g, "host", Action{Type: "judge", Player: "a"}, startTime)
	deny(t, g, "a", Action{Type: "buzz"})
	hint(t, g, 1)
	deny(t, g, "a", Action{Type: "buzz"})
	if g.player("a").Score != 0 || g.Music.Previous[1].Delay != 12 {
		t.Fatal("lost points or timing")
	}
	step(t, g, "b", Action{Type: "buzz"}, startTime)
	step(t, g, "host", Action{Type: "judge", Player: "b"}, startTime)
	deny(t, g, "b", Action{Type: "buzz"})
	for _, id := range []string{"a", "b"} {
		step(t, g, id, Action{Type: "more"}, startTime)
	}
	if len(g.Music.Requests) != 2 {
		t.Fatal("missing votes")
	}
	deny(t, g, "host", Action{Type: "play", Index: 3})
	hint(t, g, 2)
	hint(t, g, 1)
	if g.musicPoints() != 1 || len(g.Music.Requests) != 0 || len(g.Attempted) > 0 {
		t.Fatal("wrong replay value")
	}
	step(t, g, "a", Action{Type: "buzz"}, startTime)
	step(t, g, "host", Action{Type: "judge", Player: "a", Correct: true}, startTime)
	v := g.snapshot("b", nil)
	if g.player("a").Score != 1 || g.Phase != solution || v.Music.Title != "Private song" || v.Music.Played != 3 || len(v.Music.Clips) > 0 {
		t.Fatal("answer or award incorrect")
	}
	deny(t, g, "host", Action{Type: "judge", Player: "a", Correct: true})
	hint(t, g, 1)
	hint(t, g, 3)
	host(t, g, "next")
	if g.Round != 1 || g.Music.Part != 0 || g.Phase != ready || g.player("a").Score != 1 {
		t.Fatal("wrong transition")
	}
	host(t, g, "reveal")
	if g.musicPoints() != 0 || g.player("a").Score != 1 {
		t.Fatal("skip")
	}
	host(t, g, "next")
	hint(t, g, 1)
	hint(t, g, 2)
	deny(t, g, "host", Action{Type: "play", Index: 3})
	deny(t, g, "b", Action{Type: "more"})
	hint(t, g, 2)
	step(t, g, "b", Action{Type: "buzz"}, startTime)
	step(t, g, "host", Action{Type: "judge", Player: "b", Correct: true}, startTime)
	if g.player("b").Score != 1 {
		t.Fatal("replay changed value")
	}
	host(t, g, "next")
	hint(t, g, 1)
	step(t, g, "b", Action{Type: "buzz"}, startTime)
	step(t, g, "host", Action{Type: "judge", Player: "b", Correct: true}, startTime)
	if g.player("b").Score != 3 || g.snapshot("b", nil).Music.Points != 2 {
		t.Fatal("hard hint must award 2 points")
	}
	host(t, g, "next")
	host(t, g, "reveal")
	host(t, g, "next")
	if g.Phase != finished {
		t.Fatal("did not finish")
	}
	host(t, g, "again")
	if g.Phase != lobby || g.player("b").Score != 0 || len(g.Quiz.Songs) != 5 {
		t.Fatal("replay")
	}
}

func TestMusicDrawAndArrivalOrder(t *testing.T) {
	g := musicGame(1)
	g.Players = append(g.Players, Player{ID: "c"}, Player{ID: "d"})
	host(t, g, "start")
	hint(t, g, 1)
	counts := map[string]int{}
	for range 400 {
		g.Phase = listening
		g.Buzzes = nil
		for _, id := range []string{"a", "b", "c", "d"} {
			ms := int64(13)
			if id == "a" {
				ms += 1
			}
			step(t, g, id, Action{Type: "buzz"}, startTime.Add(time.Duration(ms)*time.Millisecond))
		}
		counts[g.Buzzes[0].ID]++
		if g.Buzzes[3].ID != "a" || g.Buzzes[3].Delay != 1 || g.Buzzes[2].Delay != 0 {
			t.Fatal(g.Buzzes)
		}
	}
	if len(counts) != 3 {
		t.Fatal("all three tied players must be eligible", counts)
	}
}

func TestLegacyMusicRoom(t *testing.T) {
	s, err := newServer(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	for _, tc := range []struct {
		phase                                          string
		part, played, wantPart, wantPlayed, wantPoints int
	}{
		{listening, 1, 1, 1, 1, 2},
		{listening, 2, 2, 2, 2, 1},
		{judging, 3, 1, 2, 1, 1},
		{solution, 1, 4, 1, 3, 3},
	} {
		g := musicGame(2)
		for i := range g.Quiz.Songs {
			g.Quiz.Songs[i].Clips = []string{"hard", "medium", "easy", "reveal"}
		}
		g.Phase = tc.phase
		g.Music = MusicState{Part: tc.part, Played: tc.played, Sequence: 7}
		if g.Phase == solution {
			g.Outcome = "correct"
			g.Players[0].Score = 3
		}
		raw, err := json.Marshal(g)
		if err != nil {
			t.Fatal(err)
		}
		code := randomID(4)
		if _, err := s.db.Exec("INSERT INTO games VALUES(?,?)", code, raw); err != nil {
			t.Fatal(err)
		}
		rm, err := s.load(code)
		if err != nil {
			t.Fatal(err)
		}
		m := rm.game.snapshot("host", nil).Music
		if m.Part != tc.wantPart || m.Played != tc.wantPlayed || m.Points != tc.wantPoints || m.Sequence != 7 || rm.game.Players[0].Score != g.Players[0].Score {
			t.Fatalf("bad restored song: %+v", m)
		}
		for _, song := range rm.game.Quiz.Songs {
			if strings.Join(song.Clips, ",") != "hard,easy,reveal" {
				t.Fatalf("wrong clips: %v", song.Clips)
			}
		}
	}
}
