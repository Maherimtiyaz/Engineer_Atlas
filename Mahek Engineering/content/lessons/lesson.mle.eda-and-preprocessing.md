---
id: lesson.mle.eda-and-preprocessing
title: Exploratory data analysis and preprocessing
type: text
track: ai-ml
topics: [Exploratory data analysis, Data preprocessing]
est_min: 55
objectives:
  - Explore a dataset with summary statistics, category counts, correlation and group medians.
  - Save a histogram and a scatter plot to a PNG file with Matplotlib, without needing a screen.
  - Fill missing values, scale numeric columns and one-hot encode categories with scikit-learn.
  - Fit every preprocessing step on the training split only, and explain why that prevents data leakage.
prerequisites: [lesson.mle.pandas-clean-group-join, lesson.mle.probability-sampling-splits]
real_world: >
  Before training anything, an ML engineer looks at the data: ranges, gaps, skew, odd categories and which
  features move with the target. Most models then need numbers on similar scales with no gaps and no text, so
  preprocessing is part of every pipeline. A subtle but common mistake is computing averages or scales on the
  whole dataset before splitting, which leaks test information into training and makes scores look better
  than they will be in production.
visual: |
  raw table (area has gaps, city is text)
        │
        ├─ EDA: describe(), value_counts(), corr(), groupby().median(), eda.png
        │
        ├─ train_test_split ─► X_train (150 rows)        X_test (50 rows)
        │                          │                         │
        │             prep.fit_transform(X_train)     prep.transform(X_test)
        │               learns: median of area           reuses what was learned
        │                       mean and std of area     (nothing is learned from test)
        │                       the list of cities
        ▼
  model-ready numbers: [area_scaled, city_Delhi, city_Mumbai, city_Pune]
visual_alt: >
  A raw table with gaps in the area column and a text city column is first explored with summary statistics,
  counts, correlation and a saved plot. It is then split into 150 training rows and 50 test rows. The
  preprocessing step is fitted on the training rows, where it learns the median and the mean and standard
  deviation of area and the list of cities, and is only applied to the test rows. The result is four numeric
  columns: scaled area and one column per city.
visual_caption: Explore everything, then split, then learn preprocessing from the training rows only.
references:
  - {resource: pandas-getting-started, role: primary, note: "The tutorials on summary statistics and on creating plots."}
  - {resource: sklearn-getting-started, role: primary, note: "Transformers and pipelines: the fit and transform pattern and chaining preprocessing steps."}
  - {resource: yt-campusx-100-days-ml, role: secondary, note: "The videos on exploratory data analysis, feature scaling, encoding and missing values."}
  - {resource: kaggle-pandas, role: secondary, note: "The exercises on summary functions and missing values."}
walkthrough: |
  import matplotlib
  matplotlib.use("Agg")                       # draw to files; no window needed
  import matplotlib.pyplot as plt
  import numpy as np
  import pandas as pd
  from sklearn.compose import ColumnTransformer
  from sklearn.impute import SimpleImputer
  from sklearn.model_selection import train_test_split
  from sklearn.pipeline import make_pipeline
  from sklearn.preprocessing import OneHotEncoder, StandardScaler

  # A small made-up housing table, with some areas missing.
  rng = np.random.default_rng(7)
  n = 200
  area = rng.normal(90, 25, n).clip(30, None).round()
  city = rng.choice(["Pune", "Mumbai", "Delhi"], n, p=[0.5, 0.3, 0.2])
  price = (area * 0.08 + np.where(city == "Mumbai", 4.0, 0.0) + rng.normal(0, 1.0, n)).round(2)
  df = pd.DataFrame({"area": area, "city": city, "price": price})
  df.loc[rng.choice(n, 12, replace=False), "area"] = np.nan

  # EDA: shape, missing values, summary statistics, categories, correlation.
  print(df.shape, "missing:", df.isna().sum().to_dict())
  print(df.describe().round(1))
  print(df["city"].value_counts().to_dict())
  print("corr(area, price) =", round(df["area"].corr(df["price"]), 3))
  print(df.groupby("city")["price"].median())

  fig, axes = plt.subplots(1, 2, figsize=(9, 3.5))
  df["price"].plot.hist(bins=20, ax=axes[0], title="price")
  df.plot.scatter(x="area", y="price", ax=axes[1], title="area vs price")
  fig.tight_layout()
  fig.savefig("eda.png", dpi=100)
  print("saved eda.png")

  # Preprocessing. Split FIRST, then learn medians, means and categories from train only.
  X, y = df[["area", "city"]], df["price"]
  X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.25, random_state=0)
  prep = ColumnTransformer([
      ("num", make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), ["area"]),
      ("cat", OneHotEncoder(handle_unknown="ignore"), ["city"]),
  ])
  Xt_train = prep.fit_transform(X_train)     # fit: learn from train; transform: apply
  Xt_test = prep.transform(X_test)           # transform only: no peeking at test
  print(Xt_train.shape, Xt_test.shape, list(prep.get_feature_names_out()))
  print("scaled area train mean %.2f std %.2f" % (Xt_train[:, 0].mean(), Xt_train[:, 0].std()))
  print("missing after:", int(np.isnan(Xt_train).sum()))
  print(prep.transform(pd.DataFrame({"area": [np.nan], "city": ["Chennai"]})).round(2))

  # Output (numpy 2.5, pandas 3.1, scikit-learn 1.9, matplotlib 3.11):
  # (200, 3) missing: {'area': 12, 'city': 0, 'price': 0}
  #         area  price
  # count  188.0  200.0
  # mean    86.4    8.0
  # std     21.7    2.8
  # min     30.0    2.0
  # 25%     73.0    5.9
  # 50%     86.5    7.4
  # 75%    100.2    9.7
  # max    146.0   15.1
  # {'Pune': 98, 'Mumbai': 61, 'Delhi': 41}
  # corr(area, price) = 0.7
  # city
  # Delhi      6.220
  # Mumbai    11.090
  # Pune       6.725
  # Name: price, dtype: float64
  # saved eda.png
  # (150, 4) (50, 4) ['num__area', 'cat__city_Delhi', 'cat__city_Mumbai', 'cat__city_Pune']
  # scaled area train mean -0.00 std 1.00
  # missing after: 0
  # [[0.02 0.   0.   0.  ]]
guided_exercise: >
  Open eda.png. The histogram shows the spread of prices and the scatter shows price rising with area, which
  matches the correlation of 0.7. The group medians show Mumbai about 4 to 5 higher than the other cities, which is
  how the data was generated. Now look at the last line of output: a row with no area and an unseen city
  "Chennai" becomes the training median of area (scaled to 0.02, because the median is slightly above the
  mean) and all zeros for the city columns, because `handle_unknown="ignore"` was set. Remove that argument
  and run again to see the error you would get in production when a new category appears.
independent_exercise: >
  Show the leak in numbers. Write a version that calls `StandardScaler().fit(X_all)` on the whole area column
  (after imputing) and then splits, and compare the mean and standard deviation it learned with the ones
  learned from the training rows only (`prep.named_transformers_["num"][-1].mean_`). They differ, so the leaky
  version used information from the test rows. Then add a `log_price` column with `np.log` and save a second
  PNG comparing the histograms of price and log_price side by side.
quiz:
  - id: q.mledata.8
    stem: Why fit the scaler and imputer on the training split only?
    options: ["It is faster", "Statistics learned from test rows leak information about the test set into training, so the test score becomes too optimistic", "scikit-learn requires it", "The test set has no missing values"]
    answer: 1
    explanation: The test set stands in for future data you do not have yet. Learn everything from training rows, then only `transform` the test rows.
  - id: q.mledata.9
    stem: A `city` column has the values Pune, Mumbai and Delhi. What does one-hot encoding produce?
    options: ["One column with the numbers 0, 1 and 2", "Three 0/1 columns, one per city, with exactly one 1 in each row", "The city name's length", "A single column of the alphabetical rank"]
    answer: 1
    explanation: Numbering the cities 0, 1, 2 would wrongly tell a model that Delhi is "between" the others. One-hot avoids an invented order.
  - id: q.mledata.10
    stem: After `StandardScaler`, what are the mean and standard deviation of a scaled column on the data it was fitted on?
    options: ["0 and 1", "1 and 0", "Between 0 and 1", "The same as before"]
    answer: 0
    explanation: Standardising subtracts the mean and divides by the standard deviation. It does not squeeze values into 0 to 1; that is min-max scaling.
  - id: q.mledata.11
    stem: A numeric column is missing in 6% of rows and has a few very large values. Which simple fill is usually safest?
    options: ["The mean", "The median", "Zero", "The maximum"]
    answer: 1
    explanation: The median is not pulled by a few extreme values. Zero can be a real, very different value; consider also adding a "was missing" flag column.
assignment: >
  Take the cleaned CSV from the Pandas assignment (or any public tabular dataset). Write an EDA script that
  saves at least two plots to PNG files and prints the summary statistics you used to decide on preprocessing.
  Then build a `ColumnTransformer` for its numeric and categorical columns, fit it on a training split only,
  and print the final feature names and shapes for train and test.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Explore first

Exploratory data analysis (EDA) answers simple questions before modelling: how many rows, which values are
missing, what range each column covers, how categories are distributed and which features move with the
target. `describe()`, `value_counts()`, `corr()` and `groupby(...).median()` cover most of it. Plots show
what summaries hide, such as skew, clusters and outliers. With `matplotlib.use("Agg")` and `savefig` you can
make them on a server and open the files later.

## Preprocessing steps

Missing values: fill numbers with the median (or mean) and categories with the most frequent value or an
explicit "missing" label. Scaling: `StandardScaler` puts numeric columns on a mean 0, standard deviation 1
scale, which matters for models that use distances or gradient descent. Encoding: `OneHotEncoder` turns each
category into its own 0/1 column; `handle_unknown="ignore"` stops new categories from crashing predictions.
`ColumnTransformer` applies the right steps to the right columns.

## Fit on train, transform everywhere

Every preprocessing step learns something: a median, a mean, a list of categories. Split first, call
`fit_transform` on the training rows, and only `transform` on the test rows and on future data. Keeping the
steps in one fitted object means the exact same preprocessing runs in training and in production.
