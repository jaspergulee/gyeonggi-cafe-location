"""Finds the cafes among restaurants: license category, name rules and an n-gram model of names

C cafe, B bakery, O other, U undecided
"""

import re
from typing import Self

import numpy as np
import pandas as pd
from scipy.sparse import csr_matrix, hstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

BAKERY = ["과자점", "아이스크림", "떡카페"]
OTHER = {
    "일반": [
        "한식", "중국식", "일식", "호프/통닭", "분식", "통닭(치킨)", "정종/대포집/소주방",
        "식육(숯불구이)", "횟집", "김밥(도시락)", "뷔페식", "외국음식전문점(인도,태국등)",
        "패밀리레스트랑", "탕류(보신용)", "냉면집", "감성주점", "복어취급",
    ],
    "휴게": ["분식", "패스트푸드", "편의점", "일반조리판매", "푸드트럭", "김밥(도시락)"],
}  # fmt: skip
AMBIGUOUS = ["일반|기타", "일반|경양식", "일반|까페", "휴게|기타 휴게음식점", "휴게|다방"]
UNSURE = {"C": 0.20, "B": 0.02, "O": 0.78}  # shares in a sample of undecided labels

BRANCH = "진아언제전광원청충경공양파상여영나무성"
NOT_FOOD = (
    r"pc방|pc카페|pc클럽|pc존|pc아레나|pc ?cafe|(?<!커)(?<!에스)피씨|피시방|스터디 ?카페|스터디|독서실|"
    r"보드 ?게임|보드카페|키즈 ?카페|키즈파크|키즈랜드|실내 ?놀이터|트램폴린|슬라임|만화 ?카페|만화방|"
    r"노래방|노래연습장|코인노래|방탈출|\bvr\b|vr ?카페|브이알|(?<![쉬이쇼])룸 ?카페|멀티방|멀티룸|파티룸|"
    r"낚시|당구|볼링|스크린|편의점|gs25|지에스25|세븐일레븐|이마트24|emart24|미니스톱|애견 ?카페|"
    r"강아지 ?카페|도그 ?카페|dog ?cafe|고양이 ?카페|캣 ?카페|cat ?cafe|동물 ?카페|라쿤|미어캣|"
    r"구내식당|직원식당|급식|카페테리아|cafeteria|세탁|런드리|퍼즐|마작|사주|타로 ?카페|힐링 ?타로|"
    r"타로마님|반지 ?공방|반지만들기|반지카페|코워킹|공유오피스|플레이하우스|베이프|vape|전자담배"
)
PUB = (
    rf"호프(?!만)|포차|포장마차|(?<![{BRANCH}])주점|이자카야|선술집|와인 ?바|칵테일|위스키|하이볼|홀덤|"
    r"(?<!미)소주(?!먹)|막걸리|노가리|맥주|(?:^|[\s(])비어(?!드)|"
    r"비어(?:홀|하우스|가든|킹|팩토리|펍|캐빈|룸|탭)|브루어리|양조|탭룸|라이브 ?카페"
)
PUB_WEAK = r"\bpub\b|\bbar\b|펍"
DRINK = (
    r"밀크|milk|주스|쥬스|juice|\btea\b|티 ?바|스무디|smoothie|버터|butter|소프트|soft|"
    r"샐러드|salad|샌드위치|sandwich|쉐이크|shake"
)
MEAL = (
    r"식당|국밥|국수|칼국수|냉면|김밥|분식|떡볶이|치킨|통닭|닭강정|피자|버거|돈까스|돈가스|카츠|라멘|우동|"
    r"소바|초밥|스시|횟집|곱창|막창|족발|보쌈|삼겹|갈비|고기|샤브|마라탕|마라샹궈|쌀국수|반미|타코|부리또|"
    r"케밥|짬뽕|짜장|반점|감자탕|찌개|파스타|스테이크|레스토랑|비스트로|다이닝|포케|샐러드|도시락|순대|만두|"
    r"덮밥|정식(?!품)|한식|중식|일식|양식|그릴(?!드)|grill|오리지널팬케이크"
)
COFFEE = (
    r"커피|coffee|로스터|roast|에스프레소|espresso|프레소|spresso|카페|cafe|café|까페|커피숍|다방|"
    r"(?<!파)티하우스|tea ?house|찻집"
)
DESSERT = (
    r"베이커리|bakery|베이크|bake|브레드|bread|제과|과자점|파티세리|patisserie|불랑|블랑제|도넛|donut|"
    r"도너츠|베이글|bagel|디저트|dessert|케이크|케익|cake|젤라또|gelato|마카롱|빙수|와플|크로플|타르트|"
    r"휘낭시에|스콘|푸딩|아이스크림|요거트|탕후루"
)


def rule_label(name: pd.Series) -> pd.Series:
    """Label from the name. Rules in order: not food, pub, meals, coffee, dessert"""
    lower = [s.lower() if isinstance(s, str) else "" for s in name]
    hit = lambda pattern: np.array([re.search(pattern, s) is not None for s in lower])
    coffee, dessert, meal = hit(COFFEE), hit(DESSERT), hit(MEAL)
    pub = hit(PUB) | (hit(PUB_WEAK) & ~coffee & ~dessert & ~hit(DRINK))
    label = np.select(
        [hit(NOT_FOOD) | pub, meal & ~coffee & ~dessert, coffee & ~meal, dessert & ~meal & ~coffee],
        ["O", "O", "C", "B"],
        "",
    )
    return pd.Series(label, index=name.index)


def active(L: pd.DataFrame) -> pd.Series:
    return ~L["temporary"] & (L["open_year"] >= 2000)


def ambiguous(L: pd.DataFrame) -> pd.Series:
    return (L["source"] + "|" + L["category"]).isin(AMBIGUOUS) & active(L)


def reference(L: pd.DataFrame, size: int = 40000) -> pd.DataFrame:
    """Training sample in which the license category settles the label"""
    L = L[active(L)]
    source, category = L["source"], L["category"]
    masks = {
        "C": (source == "휴게") & (category == "커피숍"),
        "B": (source == "제과") | ((source == "휴게") & category.isin(BAKERY)),
        "O": ((source == "일반") & category.isin(OTHER["일반"]))
        | ((source == "휴게") & category.isin(OTHER["휴게"])),
    }
    parts = [
        L[m].sample(min(size, int(m.sum())), random_state=0).assign(y=y) for y, m in masks.items()
    ]
    return pd.concat(parts, ignore_index=True)


class CafeClassifier:
    """A model of the names, then a second one that adds category, area and year"""

    def __init__(self):
        tfidf = {"analyzer": "char_wb", "ngram_range": (1, 3), "sublinear_tf": True}
        self.names = TfidfVectorizer(min_df=3, **tfidf)
        self.names_final = TfidfVectorizer(min_df=2, **tfidf)
        self.base = LogisticRegression(max_iter=3000, C=4.0, class_weight="balanced")
        self.final = LogisticRegression(max_iter=5000, C=2.0)

    def fit(self, reference: pd.DataFrame, labeled: pd.DataFrame) -> Self:
        self.base.fit(self.names.fit_transform(reference["name_norm"].fillna("")), reference["y"])
        sure, unsure = labeled[labeled["y"].notna()], labeled[labeled["y"].isna()]
        rows = pd.concat([sure, *[unsure] * len(UNSURE)], ignore_index=True)
        y = [*sure["y"], *np.repeat(list(UNSURE), len(unsure))]
        w = [*sure["weight"].fillna(1.0), *np.repeat(list(UNSURE.values()), len(unsure))]
        self.names_final.fit(rows["name_norm"].fillna(""))
        self.final.fit(self._features(rows), y, sample_weight=np.array(w))
        return self

    def _features(self, d: pd.DataFrame):
        name = d["name_norm"].fillna("")
        p = self.base.predict_proba(self.names.transform(name))
        p = p[:, [list(self.base.classes_).index(c) for c in "CBO"]]
        kind = d["source"] + "|" + d["category"]
        numeric = np.column_stack(
            [
                np.log1p(d["area"].fillna(40).clip(0, 3000)),
                (d["open_year"].fillna(2015) - 2015) / 10,
                *[(kind == k).astype(float) for k in AMBIGUOUS],
                p,
                np.log(p + 1e-4),
            ]
        )
        return hstack([self.names_final.transform(name), csr_matrix(numeric)]).tocsr()

    def predict(self, d: pd.DataFrame) -> np.ndarray:
        p = self.final.predict_proba(self._features(d))
        return p[:, np.isin(self.final.classes_, ["C", "B"])].sum(1)


def train(seoul: pd.DataFrame, target: pd.DataFrame, gold: pd.DataFrame, weak: pd.DataFrame):
    labeled = gold.merge(pd.concat([seoul, target], ignore_index=True), on="license_id")
    labeled["y"] = labeled["label"].map({"C": "C", "B": "B", "R": "O", "P": "O", "X": "O"})
    labeled = labeled[labeled["y"].notna() | ~labeled["review"]]
    weak = weak[~weak["license_id"].isin(labeled["license_id"])]
    ref = reference(seoul)
    known = seoul.loc[seoul["license_id"].isin(gold["license_id"]), "name_norm"]
    ref = ref[~ref["name_norm"].isin(set(known.dropna()))]
    return CafeClassifier().fit(ref, pd.concat([labeled, weak], ignore_index=True))


def classify(L: pd.DataFrame, model: CafeClassifier, gold: pd.DataFrame) -> pd.DataFrame:
    """Probability of a cafe. In order: gold label, coffee brand, name rules, model"""
    gold = gold.set_index("license_id")["label"].replace("U", np.nan).dropna()
    is_cafe = lambda label: label.isin(["C", "B"]).astype(float)

    q = L[ambiguous(L)]
    rule, known = rule_label(q["name"]), q["license_id"].map(gold)
    q = q.assign(p_cafe=model.predict(q), tier="model")
    q.loc[rule != "", "tier"] = "rule"
    q.loc[rule != "", "p_cafe"] = is_cafe(rule[rule != ""])
    q.loc[q["coffee_brand"], ["tier", "p_cafe"]] = ["brand", 1.0]
    q.loc[known.notna(), "tier"] = "gold"
    q.loc[known.notna(), "p_cafe"] = is_cafe(known[known.notna()])

    source, category = L["source"], L["category"]
    fixed = L[
        active(L)
        & (
            (source.isin(["휴게", "일반"]) & (category == "전통찻집"))
            | ((source == "휴게") & category.isin(["커피숍", *BAKERY]))
            | (source == "제과")
        )
    ]
    known = fixed["license_id"].map(gold)
    excluded = (rule_label(fixed["name"]) == "O") & ~fixed["coffee_brand"]
    fixed = fixed.assign(p_cafe=(~excluded).astype(float), tier="category")
    fixed.loc[known.notna(), "tier"] = "gold"
    fixed.loc[known.notna(), "p_cafe"] = is_cafe(known[known.notna()])
    return pd.concat([fixed, q], ignore_index=True)[["license_id", "tier", "p_cafe"]]


def apply_review(labels: pd.DataFrame, L: pd.DataFrame, review: pd.DataFrame) -> pd.DataFrame:
    """Applies the second review of rural restaurants of 150 m² or more"""
    target = L[
        L["suburb"] & (L["source"] == "일반") & (L["open_year"] >= 2005) & (L["area"] >= 150)
    ]["license_id"]
    settled = labels.loc[labels["tier"] != "model", "license_id"]
    review = review[review["license_id"].isin(target) & ~review["license_id"].isin(settled)]
    rest = labels[~labels["license_id"].isin(review["license_id"])]
    review = review.assign(tier="review", p_cafe=review["p"])[["license_id", "tier", "p_cafe"]]
    return pd.concat([rest, review], ignore_index=True)
