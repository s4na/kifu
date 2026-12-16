package review

import (
	"cmp"
	"errors"
	"slices"
	"strings"
	"time"
)

var ErrAnswered = errors.New("すでに回答されています。履歴を確認してください")

type Repository interface {
	PendingCounts() ([]PendingCount, error)
	ListReviews(ReviewFilter) (ReviewList, error)
	InsertReview(Review) (Review, error)
	RecordAnswer(Review) error
}

type Service struct {
	Repo      Repository
	Platforms Platforms
}

func (s Service) List(f ReviewFilter) (ReviewList, error) {
	f.State = cmp.Or(f.State, "pending")
	if f.ID < 0 || f.IssueID < 0 || !slices.Contains([]string{"pending", "answered", "all"}, f.State) {
		return ReviewList{}, errors.New("確認事項の ID または絞り込み条件を確認してください")
	}
	return s.Repo.ListReviews(f)
}

func (s Service) Create(input NewReview) (Review, error) {
	r, err := Prepare(input, time.Now(), s.Platforms)
	if err != nil {
		return Review{}, err
	}
	return s.Repo.InsertReview(r)
}

func Prepare(in NewReview, now time.Time, ps Platforms) (Review, error) {
	if err := in.normalizeSource(ps); err != nil {
		return Review{}, err
	}
	in.Question = strings.TrimSpace(in.Question)
	in.Kind = cmp.Or(in.Kind, "approval")
	in.Format = cmp.Or(in.Format, "text")
	if in.IssueID <= 0 || in.PreviousID < 0 || in.Question == "" {
		return Review{}, errors.New("対象のイシューと質問を指定してください")
	}
	if in.Format != "text" && in.Format != "html" {
		return Review{}, errors.New("資料の形式は text または html を指定してください")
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

func (s Service) Answer(input AnswerReview) (Review, error) {
	value := strings.TrimSpace(input.Answer)
	if input.ID <= 0 || value == "" {
		return Review{}, errors.New("確認事項の ID と回答を指定してください")
	}
	// The material and choices are immutable. Only the first answer can be recorded.
	rows, err := s.List(ReviewFilter{ID: input.ID, State: "all"})
	if err != nil {
		return Review{}, err
	}
	if len(rows.Reviews) == 0 {
		return Review{}, errors.New("確認事項が見つかりません")
	}
	r := rows.Reviews[0]
	if r.AnsweredAt != "" {
		return Review{}, ErrAnswered
	}
	if (r.Kind == "approval" && value != "approve" && value != "return") ||
		(r.Kind == "choice" && !slices.Contains(r.Options, value)) {
		return Review{}, errors.New("提示された選択肢から回答を選んでください")
	}
	r.Answer, r.Reason, r.AnsweredAt = value, strings.TrimSpace(input.Reason), time.Now().UTC().Format(time.RFC3339Nano)
	if err := s.Repo.RecordAnswer(r); err != nil {
		return Review{}, err
	}
	return r, nil
}

func (s Service) Counts() ([]PendingCount, error) { return s.Repo.PendingCounts() }
