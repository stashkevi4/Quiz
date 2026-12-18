package main

import "testing"

func TestListenAddr(t *testing.T) {
	for _, tc := range []struct{ addr, port, want string }{
		{"", "", ":8080"},
		{"", "31415", "0.0.0.0:31415"},
		{"127.0.0.1:18087", "31415", "127.0.0.1:18087"},
	} {
		t.Setenv("HTTP_ADDR", tc.addr)
		t.Setenv("PORT", tc.port)
		if got := listenAddr(); got != tc.want {
			t.Errorf("HTTP_ADDR=%q PORT=%q: got %q, want %q", tc.addr, tc.port, got, tc.want)
		}
	}
}
