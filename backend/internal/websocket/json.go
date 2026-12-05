package websocket

import "encoding/json"

func marshal(v interface{}) ([]byte, error) {
	return json.Marshal(v)
}
