package main

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"regexp"
	"slices"
)

const (
	ready      = "ready"
	listening  = "listening"
	hintCount  = 2
	revealClip = hintCount + 1
)

type Song struct {
	Title string   `json:"title"`
	Clips []string `json:"clips"`
}

var audioKey = regexp.MustCompile("^[a-f0-9]{64}$")

func (q Quiz) validatePlaylist() error {
	if len(q.Songs) == 0 || len(q.Rounds) != 0 || q.Theme != "" {
		return errors.New("Додайте пісню для першого раунду")
	}
	for i, song := range q.Songs {
		if !validText(song.Title, 160) || len(song.Clips) != revealClip {
			return fmt.Errorf("Раунд %d. Потрібні назва, дві підказки й уривок для розкриття", i+1)
		}
		for _, hash := range song.Clips {
			if !audioKey.MatchString(hash) {
				return fmt.Errorf("Раунд %d. Перевірте аудіофайли", i+1)
			}
		}
	}
	return nil
}

// Part is the highest unlocked hint. Played can point back to any previous
// hint without changing Part, the active race, or the round's score.
type MusicState struct {
	Part     int      `json:"part"`
	Played   int      `json:"played"`
	Sequence int      `json:"sequence"`
	Started  int64    `json:"started"`
	Award    int      `json:"award,omitempty"`
	Requests []string `json:"requests"`
	Previous []Buzz   `json:"previous"`
}

// Older rooms used hard, medium, easy and reveal. Keep earned points and
// reindex the active song without restarting playback or clearing lockouts.
func (g *Game) upgradePlaylist() {
	for i := range g.Quiz.Songs {
		song := &g.Quiz.Songs[i]
		if len(song.Clips) != 4 {
			continue
		}
		song.Clips = []string{song.Clips[0], song.Clips[2], song.Clips[3]}
		if i != g.Round {
			continue
		}
		m := &g.Music
		if g.Phase == solution && g.Outcome == "correct" {
			m.Award = 4 - m.Part
		}
		if m.Part >= 2 {
			m.Part = hintCount
			m.Requests = nil
		}
		if m.Played >= 3 {
			m.Played--
		}
	}
}

type musicView struct {
	MusicState
	Points   int      `json:"points"`
	Title    string   `json:"title,omitempty"`
	Clips    []string `json:"clips,omitempty"`
	Reaction *int64   `json:"reaction,omitempty"`
}

func (v *view) musicSnapshot(g *Game, host bool) {
	v.Total = len(g.Quiz.Songs)
	m := &musicView{MusicState: g.Music, Points: g.musicPoints()}
	v.Music = m
	if g.Phase == lobby || g.Phase == finished {
		return
	}
	song := g.Quiz.Songs[g.Round]
	if host || g.Phase == solution {
		m.Title = song.Title
	}
	if host {
		m.Clips = song.Clips
	}
	if len(g.Buzzes) > 0 {
		ms := max(int64(0), g.First-g.Music.Started)
		m.Reaction = &ms
	}
	v.Buzzes, v.Attempted, v.Outcome = g.Buzzes, g.Attempted, g.Outcome
}

func (g *Game) musicPoints() int {
	if g.Phase == solution {
		return g.Music.Award
	}
	return hintCount + 1 - max(1, g.Music.Part)
}

func (g *Game) musicReady() {
	g.Music = MusicState{}
	g.First, g.Buzzes, g.Attempted, g.Outcome = 0, nil, nil, ""
	g.advance(ready)
}

func (g *Game) musicAction(id string, a Action, now int64) error {
	m := &g.Music
	active := g.Phase == listening || g.Phase == judging
	if id != "host" {
		if g.player(id) == nil || !active {
			return invalid
		}
		switch a.Type {
		case "buzz":
			if slices.Contains(g.Attempted, id) || slices.ContainsFunc(g.Buzzes, func(b Buzz) bool { return b.ID == id }) {
				return invalid
			}
			g.musicBuzz(id, now)
		case "more":
			if m.Part >= hintCount {
				return invalid
			}
			// Copy on write. Old snapshots can still be queued in socket writers.
			requests := slices.Clone(m.Requests)
			if i := slices.Index(requests, id); i >= 0 {
				m.Requests = slices.Delete(requests, i, i+1)
			} else {
				m.Requests = append(requests, id)
			}
		default:
			return invalid
		}
		return nil
	}
	switch {
	case a.Type == "start" && g.Phase == lobby:
		if len(g.Players) == 0 {
			return errors.New("Дочекайтеся гравців")
		}
		g.musicReady()
	case a.Type == "play" && (g.Phase == ready || active || g.Phase == solution):
		if a.Index < 1 || a.Index > revealClip {
			return invalid
		}
		if a.Index > m.Part {
			if g.Phase == solution {
				if a.Index != revealClip {
					return invalid
				}
			} else {
				if a.Index != m.Part+1 || a.Index > hintCount || (g.Phase == judging && !a.Force) {
					return invalid
				}
				m.Part, m.Started, m.Requests, m.Previous = a.Index, now, nil, nil
				g.Buzzes, g.Attempted, g.First = nil, nil, 0
				g.advance(listening)
			}
		}
		m.Played = a.Index
		m.Sequence++
	case a.Type == "judge" && g.Phase == judging:
		// A same-millisecond draw can change the winner while the host is looking.
		if a.Player != g.Buzzes[0].ID {
			return invalid
		}
		if a.Correct {
			m.Award = g.musicPoints()
			g.player(a.Player).Score += m.Award
			g.musicSolution("correct")
		} else {
			g.Attempted = append(g.Attempted, a.Player)
			m.Previous = g.Buzzes
			g.First, g.Buzzes = 0, nil
			g.advance(listening)
		}
	case a.Type == "reveal" && (g.Phase == ready || active):
		if g.Phase == judging && !a.Force {
			return invalid
		}
		g.musicSolution("skipped")
	case a.Type == "next" && g.Phase == solution:
		if g.Round+1 == len(g.Quiz.Songs) {
			g.Music = MusicState{}
			g.advance(finished)
		} else {
			g.Round++
			g.musicReady()
		}
	default:
		return invalid
	}
	return nil
}

func (g *Game) musicSolution(outcome string) {
	g.Music.Played = revealClip
	g.Music.Sequence++
	g.resolve(outcome)
}

// Timestamps are captured before the room lock. An earlier arrival can
// therefore be processed later. Reservoir sampling gives every player at
// the earliest millisecond an equal chance, including ties of 3 or more.
func (g *Game) musicBuzz(id string, now int64) {
	if len(g.Buzzes) == 0 || now < g.First {
		for i := range g.Buzzes {
			g.Buzzes[i].Delay += g.First - now
		}
		g.First = now
	}
	b := Buzz{id, now - g.First}
	i := len(g.Buzzes)
	for i > 0 && g.Buzzes[i-1].Delay > b.Delay {
		i--
	}
	g.Buzzes = slices.Insert(g.Buzzes, i, b)
	if b.Delay == 0 && i > 0 && rand.IntN(i+1) == 0 {
		g.Buzzes[0], g.Buzzes[i] = g.Buzzes[i], g.Buzzes[0]
	}
	// Keep the same turn so slower players can still see their time gap.
	g.Phase = judging
}
