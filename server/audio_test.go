package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func pcmTestFile(seconds float64) []byte {
	b := make([]byte, wavHeader+int(pcmSecond*seconds))
	copy(b, "RIFF")
	copy(b[8:], "WAVEfmt ")
	copy(b[36:], "data")
	for offset, value := range map[int]int{4: len(b) - 8, 16: 16, 24: 44100, 28: pcmSecond, 40: len(b) - 44} {
		binary.LittleEndian.PutUint32(b[offset:], uint32(value))
	}
	for offset, value := range map[int]uint16{20: 1, 22: 2, 32: 4, 34: 16} {
		binary.LittleEndian.PutUint16(b[offset:], value)
	}
	return b
}

func TestMusicUploadsAndReload(t *testing.T) {
	s, err := newServer(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	routes := s.routes("")
	request := func(method, path string, body []byte, want int) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		routes.ServeHTTP(w, httptest.NewRequest(method, path, bytes.NewReader(body)))
		if w.Code != want {
			t.Fatalf("%s %s received %d instead of %d", method, path, w.Code, want)
		}
		return w
	}
	request(http.MethodPost, "/api/audio", []byte("broken"), 400)
	request(http.MethodPost, "/api/audio", pcmTestFile(0), 400)
	broken := pcmTestFile(1)
	broken[24] = 0
	request(http.MethodPost, "/api/audio", broken, 400)
	add := func(seconds float64) string {
		t.Helper()
		wav := pcmTestFile(seconds)
		var reply struct{ Hash string }
		w := request(http.MethodPost, "/api/audio", wav, 200)
		if json.Unmarshal(w.Body.Bytes(), &reply) != nil || len(reply.Hash) != 64 {
			t.Fatal("missing audio key")
		}
		if !bytes.Equal(request("GET", "/api/audio/"+reply.Hash, nil, 200).Body.Bytes(), wav) {
			t.Fatal("audio not preserved")
		}
		request("GET", "/api/images/"+reply.Hash, nil, 404)
		return reply.Hash
	}
	short, one, long := add(0.5), add(1), add(3.25)
	q := musicGame(1).Quiz
	create := func(want int) *httptest.ResponseRecorder {
		t.Helper()
		data, _ := json.Marshal(q)
		return request(http.MethodPost, "/api/rooms", data, want)
	}
	create(400) // nonexistent keys
	q.Songs[0].Clips = []string{short, short}
	create(400)
	q.Songs[0].Clips = []string{long, long, long, short}
	create(400)
	q.Songs[0].Clips = []string{long, long, short}
	create(200)
	q.Songs[0].Clips = []string{one, one, one}
	create(200)
	q.Songs[0].Clips = []string{long, short, long}
	var ticket struct{ Code string }
	if err := json.Unmarshal(create(200).Body.Bytes(), &ticket); err != nil {
		t.Fatal(err)
	}
	rm, err := s.load(ticket.Code)
	if err != nil {
		t.Fatal(err)
	}
	g := rm.game
	p, err := g.join("First")
	if err != nil {
		t.Fatal(err)
	}
	host(t, &g, "start")
	hint(t, &g, 1)
	step(t, &g, p.ID, Action{Type: "buzz"}, startTime)
	step(t, &g, "host", Action{Type: "judge", Player: p.ID}, startTime)
	if err = rm.commit(g); err != nil {
		t.Fatal(err)
	}
	delete(s.rooms, ticket.Code)
	again, err := s.load(ticket.Code)
	if err != nil {
		t.Fatal(err)
	}
	v := again.game.snapshot("host", nil)
	if v.Music.Part != 1 || v.Music.Clips[0] != long || v.Music.Clips[2] != long || v.Attempted[0] != p.ID || v.Music.Previous[0].ID != p.ID {
		t.Fatal("lost audio, lockout or previous race")
	}
}
