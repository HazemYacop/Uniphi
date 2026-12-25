package api

import (
	"encoding/json"
	"regexp"
	"strconv"
	"strings"
)

type requirementField struct {
	Label string `json:"label"`
	Type  string `json:"type"`
}

type classRequirements struct {
	FieldDefs    []requirementField
	EmailDomains []string
	StudentIDMin *int
	StudentIDMax *int
}

func (r classRequirements) FieldLabels() []string {
	labels := make([]string, 0, len(r.FieldDefs))
	for _, field := range r.FieldDefs {
		labels = append(labels, field.Label)
	}
	return labels
}

func (r classRequirements) FieldTypes() []string {
	types := make([]string, 0, len(r.FieldDefs))
	for _, field := range r.FieldDefs {
		types = append(types, field.Type)
	}
	return types
}

var (
	requirementFieldTypes = map[string]bool{"text": true, "number": true, "email": true}
	domainPattern         = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$`)
	boundPattern          = regexp.MustCompile(`^\d{1,12}$`)
	digitsPattern         = regexp.MustCompile(`^\d+$`)
)

func parseRequirementFields(raw any) []requirementField {
	fields := []requirementField{}
	items, ok := raw.([]any)
	if !ok {
		return fields
	}
	for _, item := range items {
		switch typed := item.(type) {
		case string:
			if label := strings.TrimSpace(typed); label != "" {
				fields = append(fields, requirementField{Label: label, Type: "text"})
			}
		case map[string]any:
			label, _ := typed["label"].(string)
			label = strings.TrimSpace(label)
			if label == "" {
				continue
			}
			fieldType := "text"
			if value, ok := typed["type"].(string); ok && requirementFieldTypes[value] {
				fieldType = value
			}
			fields = append(fields, requirementField{Label: label, Type: fieldType})
		}
	}
	if len(fields) > 8 {
		fields = fields[:8]
	}
	return fields
}

// requirementsFromDB builds requirements from stored class columns.
func requirementsFromDB(requiredFieldsJSON, domainsJSON string, min, max int) classRequirements {
	req := classRequirements{EmailDomains: []string{}}
	if min >= 0 {
		value := min
		req.StudentIDMin = &value
	}
	if max >= 0 {
		value := max
		req.StudentIDMax = &value
	}
	if strings.TrimSpace(requiredFieldsJSON) != "" {
		var raw any
		if err := json.Unmarshal([]byte(requiredFieldsJSON), &raw); err == nil {
			req.FieldDefs = parseRequirementFields(raw)
		}
	}
	if strings.TrimSpace(domainsJSON) != "" {
		var domains []string
		if err := json.Unmarshal([]byte(domainsJSON), &domains); err == nil {
			for _, domain := range domains {
				domain = strings.ToLower(strings.TrimSpace(strings.TrimPrefix(domain, "@")))
				if domain != "" && len(req.EmailDomains) < 10 {
					req.EmailDomains = append(req.EmailDomains, domain)
				}
			}
		}
	}
	return req
}

// parseRequirementsForm reads the class settings form fields.
func parseRequirementsForm(data *reqData) (classRequirements, string) {
	req := classRequirements{EmailDomains: []string{}}
	rawJSON := strings.TrimSpace(data.Get("fieldsJson"))
	var fieldDefs []requirementField
	if rawJSON != "" {
		var raw any
		if err := json.Unmarshal([]byte(rawJSON), &raw); err != nil {
			return req, "The join requirement fields could not be read."
		}
		fieldDefs = parseRequirementFields(raw)
	} else {
		lines := strings.FieldsFunc(data.Get("requiredFields"), func(r rune) bool {
			return r == '\n' || r == '\r'
		})
		for _, line := range lines {
			label := strings.TrimSpace(line)
			if label != "" {
				fieldDefs = append(fieldDefs, requirementField{Label: label, Type: "text"})
			}
		}
	}
	if len(fieldDefs) == 0 && rawJSON == "[]" {
		fieldDefs = []requirementField{}
	}

	labels := make([]string, 0, len(fieldDefs))
	for _, field := range fieldDefs {
		labels = append(labels, field.Label)
	}
	if len(labels) > 8 {
		return req, "Add at most 8 required details."
	}
	for _, label := range labels {
		if len(label) > 60 {
			return req, "Each required detail must be 60 characters or fewer."
		}
	}
	seen := map[string]bool{}
	for _, label := range labels {
		lower := strings.ToLower(label)
		if seen[lower] {
			return req, "Each required detail must be different."
		}
		seen[lower] = true
		if label == "" {
			return req, "Each join requirement needs a label."
		}
	}

	domainParts := strings.FieldsFunc(data.Get("emailDomains"), func(r rune) bool {
		return r == ',' || r == ' ' || r == '\t' || r == '\n' || r == '\r'
	})
	domains := []string{}
	for _, part := range domainParts {
		domain := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(part), "@"))
		if domain == "" {
			continue
		}
		if len(domains) >= 10 {
			return req, "Add at most 10 email domains."
		}
		if !domainPattern.MatchString(domain) {
			return req, "Enter valid email domains, for example fci-cu.edu.eg."
		}
		domains = append(domains, domain)
	}

	parseBound := func(raw string) *int {
		if !boundPattern.MatchString(raw) {
			return nil
		}
		value, err := strconv.Atoi(raw)
		if err != nil {
			return nil
		}
		return &value
	}
	minRaw := strings.TrimSpace(data.Get("studentIdMin"))
	maxRaw := strings.TrimSpace(data.Get("studentIdMax"))
	if minRaw != "" && parseBound(minRaw) == nil {
		return req, "The minimum student ID must be a number."
	}
	if maxRaw != "" && parseBound(maxRaw) == nil {
		return req, "The maximum student ID must be a number."
	}
	var minBound, maxBound *int
	if minRaw != "" {
		minBound = parseBound(minRaw)
	}
	if maxRaw != "" {
		maxBound = parseBound(maxRaw)
	}
	if minBound != nil && maxBound != nil && *minBound > *maxBound {
		return req, "The minimum student ID must be lower than the maximum."
	}

	req.FieldDefs = fieldDefs
	req.EmailDomains = domains
	req.StudentIDMin = minBound
	req.StudentIDMax = maxBound
	return req, ""
}

func validateJoinEligibility(req classRequirements, email, studentID string) string {
	if len(req.EmailDomains) > 0 {
		domain := ""
		if parts := strings.Split(email, "@"); len(parts) > 1 {
			domain = strings.ToLower(parts[len(parts)-1])
		}
		allowed := false
		for _, item := range req.EmailDomains {
			if item == domain {
				allowed = true
				break
			}
		}
		if !allowed {
			formatted := make([]string, 0, len(req.EmailDomains))
			for _, item := range req.EmailDomains {
				formatted = append(formatted, "@"+item)
			}
			return "This class only accepts emails ending in " + strings.Join(formatted, ", ") + "."
		}
	}
	if req.StudentIDMin != nil || req.StudentIDMax != nil {
		numeric := strings.TrimSpace(studentID)
		if !digitsPattern.MatchString(numeric) {
			return "Your student ID is not accepted for this class."
		}
		value, err := strconv.ParseInt(numeric, 10, 64)
		if err != nil {
			return "Your student ID is not accepted for this class."
		}
		if (req.StudentIDMin != nil && value < int64(*req.StudentIDMin)) ||
			(req.StudentIDMax != nil && value > int64(*req.StudentIDMax)) {
			return "Your student ID is not accepted for this class."
		}
	}
	return ""
}

var emailPattern = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)

func validateJoinInfo(req classRequirements, email, studentID string, values map[string]string) string {
	if message := validateJoinEligibility(req, email, studentID); message != "" {
		return message
	}
	for _, field := range req.FieldDefs {
		value := strings.TrimSpace(values[field.Label])
		if value == "" {
			return "Enter your " + field.Label + " to join this class."
		}
		if len(value) > 200 {
			return field.Label + " must be 200 characters or fewer."
		}
		if field.Type == "number" && !digitsPattern.MatchString(value) {
			return field.Label + " must be a number."
		}
		if field.Type == "email" && !emailPattern.MatchString(value) {
			return field.Label + " must be a valid email address."
		}
	}
	return ""
}

func requirementsView(classID, className string, req classRequirements) map[string]any {
	return map[string]any{
		"classId":      classID,
		"className":    className,
		"fields":       req.FieldLabels(),
		"fieldTypes":   req.FieldTypes(),
		"emailDomains": req.EmailDomains,
	}
}
