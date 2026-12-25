package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// reqData gives handlers one way to read JSON, urlencoded, and multipart input.
type reqData struct {
	r      *http.Request
	form   *multipart.Form
	values url.Values
	fields map[string]any
}

type fileUpload struct {
	Data        []byte
	Name        string
	ContentType string
}

func parseRequest(r *http.Request) (*reqData, error) {
	contentType := strings.ToLower(r.Header.Get("Content-Type"))
	switch {
	case strings.HasPrefix(contentType, "multipart/form-data"):
		if err := r.ParseMultipartForm(8 << 20); err != nil {
			return nil, err
		}
		return &reqData{r: r, form: r.MultipartForm, values: r.MultipartForm.Value}, nil
	case strings.HasPrefix(contentType, "application/x-www-form-urlencoded"):
		if err := r.ParseForm(); err != nil {
			return nil, err
		}
		return &reqData{r: r, values: r.Form}, nil
	case strings.HasPrefix(contentType, "application/json"):
		body, err := io.ReadAll(io.LimitReader(r.Body, 6<<20))
		if err != nil {
			return nil, err
		}
		fields := map[string]any{}
		if len(bytes.TrimSpace(body)) > 0 {
			if err := json.Unmarshal(body, &fields); err != nil {
				return nil, err
			}
		}
		return &reqData{r: r, fields: fields}, nil
	default:
		return &reqData{r: r, fields: map[string]any{}}, nil
	}
}

func (d *reqData) Get(name string) string {
	if d.fields != nil {
		return stringify(d.fields[name])
	}
	return d.values.Get(name)
}

func (d *reqData) Has(name string) bool {
	if d.fields != nil {
		_, ok := d.fields[name]
		return ok
	}
	_, ok := d.values[name]
	return ok
}

func (d *reqData) GetAll(name string) []string {
	if d.fields != nil {
		raw, ok := d.fields[name]
		if !ok {
			return nil
		}
		switch typed := raw.(type) {
		case []any:
			result := make([]string, 0, len(typed))
			for _, item := range typed {
				result = append(result, stringify(item))
			}
			return result
		case []string:
			return typed
		default:
			return []string{stringify(raw)}
		}
	}
	return d.values[name]
}

func (d *reqData) Bool(name string) bool {
	if d.fields != nil {
		switch typed := d.fields[name].(type) {
		case bool:
			return typed
		case string:
			return typed == "on" || typed == "true" || typed == "1"
		case float64:
			return typed != 0
		default:
			return false
		}
	}
	value := d.values.Get(name)
	return value == "on" || value == "true" || value == "1"
}

func (d *reqData) Int(name string) (int, bool) {
	value := strings.TrimSpace(d.Get(name))
	if value == "" {
		return 0, false
	}
	parsed, err := strconv.Atoi(value)
	if err != nil {
		return 0, false
	}
	return parsed, true
}

func (d *reqData) Float(name string) (float64, bool) {
	value := strings.TrimSpace(d.Get(name))
	if value == "" {
		return 0, false
	}
	parsed, err := strconv.ParseFloat(value, 64)
	if err != nil {
		return 0, false
	}
	return parsed, true
}

// File reads an uploaded file, or returns nil when the field is empty.
func (d *reqData) File(name string) (*fileUpload, error) {
	if d.form == nil {
		return nil, nil
	}
	file, header, err := d.r.FormFile(name)
	if err != nil {
		if err == http.ErrMissingFile {
			return nil, nil
		}
		return nil, err
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, 6<<20+1))
	if err != nil {
		return nil, err
	}
	return &fileUpload{
		Data:        data,
		Name:        header.Filename,
		ContentType: header.Header.Get("Content-Type"),
	}, nil
}

func stringify(value any) string {
	switch typed := value.(type) {
	case nil:
		return ""
	case string:
		return typed
	case float64:
		if typed == float64(int64(typed)) {
			return strconv.FormatInt(int64(typed), 10)
		}
		return strconv.FormatFloat(typed, 'f', -1, 64)
	case bool:
		if typed {
			return "true"
		}
		return "false"
	default:
		return fmt.Sprintf("%v", typed)
	}
}
