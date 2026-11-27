package websocket

import (
	"encoding/json"
	"errors"
)

var ErrOrigin = errors.New("websocket origin not allowed")

func marshal(v interface{}) ([]byte, error) {
	return json.Marshal(v)
}
