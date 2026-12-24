package review

import (
	"cmp"
	"errors"
	"slices"
	"strings"
	"time"
)

func (s Service) Create(input NewReview) (Review, error) {
	if s.RequireReviewer && len(input.Choices) > 0 && input.ReviewerID == "" {
		return Review{}, errors.New("実行指示付きの質問には回答者を指定してください")
	}
	r, err := Prepare(input, time.Now(), s.Platforms)
	if err != nil {
		return Review{}, err
	}
	if r.ReviewerID != "" && !s.Directory.CanReview(r.ReviewerID) {
		return r, errors.New("回答者にはログインIDと紐づいたメンバーを指定してください")
	}
	return s.store.Insert(r)
}

func Prepare(in NewReview, now time.Time, ps Platforms) (Review, error) {
	if err := in.normalizeSource(ps); err != nil {
		return Review{}, err
	}
	in.Question = strings.TrimSpace(in.Question)
	if in.Choices != nil {
		if len(in.Options) > 0 || (in.Kind != "" && in.Kind != "choice") {
			return Review{}, errors.New("実行指示付きの choices は options と併用せず選択式で指定してください")
		}
		in.Kind = "choice"
		in.Choices = slices.Clone(in.Choices)
		for i, c := range in.Choices {
			c.Label = strings.TrimSpace(c.Label)
			c.Description = strings.TrimSpace(c.Description)
			c.Instruction = strings.TrimSpace(c.Instruction)
			if c.Description == "" || c.Instruction == "" {
				return Review{}, errors.New("各候補に説明と実行指示を指定してください")
			}
			in.Choices[i] = c
			in.Options = append(in.Options, c.Label)
		}
	}
	in.Kind = cmp.Or(in.Kind, "approval")
	in.Format = cmp.Or(in.Format, "text")
	if in.IssueID <= 0 || in.PreviousID < 0 || in.Question == "" {
		return Review{}, errors.New("対象のイシューと質問を指定してください")
	}
	switch in.Format {
	case "text", "html":
	case "ui":
		if err := validateMaterial(in.Body); err != nil {
			return Review{}, err
		}
	default:
		return Review{}, errors.New("資料の形式は text、html、ui のいずれかを指定してください")
	}
	switch in.Kind {
	case "approval", "text":
		if len(in.Options) > 0 {
			return Review{}, errors.New("選択肢は選択式でのみ指定できます")
		}
	case "choice":
		if len(in.Options) < 2 {
			return Review{}, errors.New("選択肢を2件以上入力してください")
		}
		seen := make(map[string]bool, len(in.Options))
		in.Options = slices.Clone(in.Options)
		for i, option := range in.Options {
			option = strings.TrimSpace(option)
			if option == "" || seen[option] || strings.ContainsAny(option, "\r\n") {
				return Review{}, errors.New("選択肢は重複しないように1行に1件ずつ入力してください")
			}
			in.Options[i] = option
			seen[option] = true
		}
	default:
		return Review{}, errors.New("回答方法は approval、choice、text のいずれかを指定してください")
	}
	return Review{NewReview: in, CreatedAt: now.UTC().Format(time.RFC3339Nano)}, nil
}
