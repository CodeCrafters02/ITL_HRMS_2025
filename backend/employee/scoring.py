"""Appraisal ratings, always on a 0 to 5 scale."""


def points(answer):
    """A yes counts as 5 and a no as 0; scales other than 1 to 5 are converted."""
    if answer.rating_score is None:
        return None
    q = answer.question
    if q.question_type == 'yes_no':
        return 5.0 if answer.rating_score else 0.0
    return float(answer.rating_score) / (q.max_score or 5) * 5


def role_rating(answers, role):
    values = [p for p in (points(a) for a in answers if a.question.role_type == role) if p is not None]
    return round(sum(values) / len(values), 2) if values else None


def role_ratings(evaluation):
    num = lambda v: float(v) if v is not None else None
    return {'self': num(evaluation.self_overall_rating), 'manager': num(evaluation.manager_overall_rating),
            'peer': role_rating(evaluation.answers.all(), 'peer'), 'hr': num(evaluation.hr_overall_rating)}


def perf_score(evaluation):
    values = [v for v in role_ratings(evaluation).values() if v is not None]
    return round(sum(values) / len(values), 2) if values else None


def missing_roles(evaluation):
    """Reviews the cycle asks for that have not been given yet."""
    ratings, asked = role_ratings(evaluation), {q.role_type for q in evaluation.cycle.questions.all()}
    labels = {'self': 'self appraisal', 'manager': 'manager review', 'peer': 'peer review', 'hr': 'HR appraisal'}
    return [label for role, label in labels.items() if role in asked and ratings[role] is None]


def hike_for(cycle, score):
    if score is None:
        return None
    fits = [b for b in cycle.hike_configs.all() if float(b.min_rating) <= score <= float(b.max_rating)]
    return max(fits, key=lambda b: b.min_rating).recommended_hike_percentage if fits else None
