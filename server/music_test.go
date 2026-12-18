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
		g.Quiz.Songs = append(g.Quiz.Songs, Song{Title: "Private song", Clips: []string{key, key, key, key}})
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
		if strings.Contains(string(data), "Private song") || strings.Contains(string(data), "clips") || v.Music.Points != 3 || v.Total != 5 {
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
	if g.musicPoints() != 2 || len(g.Music.Requests) != 0 || len(g.Attempted) > 0 {
		t.Fatal("wrong replay value")
	}
	step(t, g, "a", Action{Type: "buzz"}, startTime)
	step(t, g, "host", Action{Type: "judge", Player: "a", Correct: true}, startTime)
	v := g.snapshot("b", nil)
	if g.player("a").Score != 2 || g.Phase != solution || v.Music.Title != "Private song" || v.Music.Played != 4 || len(v.Music.Clips) > 0 {
		t.Fatal("answer or award incorrect")
	}
	deny(t, g, "host", Action{Type: "judge", Player: "a", Correct: true})
	hint(t, g, 1)
	hint(t, g, 4)
	host(t, g, "next")
	if g.Round != 1 || g.Music.Part != 0 || g.Phase != ready || g.player("a").Score != 2 {
		t.Fatal("wrong transition")
	}
	host(t, g, "reveal")
	if g.musicPoints() != 0 || g.player("a").Score != 2 {
		t.Fatal("skip")
	}
	host(t, g, "next")
	for i := 1; i <= 3; i++ {
		hint(t, g, i)
	}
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
	if g.player("b").Score != 4 {
		t.Fatal("3 points")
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
