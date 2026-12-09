---
id: lesson.mle.trees-forests-kmeans
title: Decision trees, random forests, overfitting and k-means
type: text
track: ai-ml
topics: [Supervised learning, Unsupervised learning, Model evaluation]
est_min: 50
objectives:
  - Train decision trees of different depths and see overfitting as a gap between training and test scores.
  - Explain why a random forest of many trees generalises better than one deep tree, and read its feature importances.
  - Cluster unlabelled data with k-means and choose k with inertia and the silhouette score.
prerequisites: [lesson.mle.pipelines-cv-leakage]
real_world: >
  Tree ensembles such as random forests and gradient-boosted trees are the usual first strong model for
  tabular data in industry, from credit risk to demand forecasting, and they need little preparation. Clustering
  is used when there are no labels at all, for example to group customers by behaviour before anyone has
  decided what the groups mean.
visual: |
  depth 1          depth 3                 no depth limit
  [x1 < 0.2?]      [x1 < 0.2?]             ...hundreds of splits...
   /      \         /      \               every training row gets its own leaf
  A        B      [x4?]   [x7?]
                  / \      / \             train 1.00   test 0.73   <- memorised noise
                 A   B    B   A

  random forest = 200 trees, each on a bootstrap sample with random features ─► majority vote
                                                     train 1.00   test 0.87
visual_alt: >
  A depth-one tree makes one split, a depth-three tree makes a few, and an unlimited tree keeps splitting
  until every training row has its own leaf, which scores 1.00 on training rows but only 0.73 on test rows.
  A random forest of 200 trees, each trained on a different sample with random features, votes and reaches
  0.87 on the test rows.
visual_caption: One deep tree memorises; many different trees voting together generalise.
references:
  - {resource: sklearn-getting-started, role: primary, note: "The same fit and predict API covers trees, forests and clustering."}
  - {resource: yt-campusx-100-days-ml, role: supplementary, note: "The decision tree, random forest and k-means videos (Hindi) explain how each algorithm splits or groups the data."}
  - {resource: google-mlcc, role: supplementary, note: "The overfitting and generalisation material explains why the training score is not enough."}
walkthrough: |
  from sklearn.datasets import make_classification, make_blobs
  from sklearn.model_selection import train_test_split, cross_val_score
  from sklearn.tree import DecisionTreeClassifier
  from sklearn.ensemble import RandomForestClassifier
  from sklearn.cluster import KMeans
  from sklearn.metrics import silhouette_score

  X, y = make_classification(n_samples=600, n_features=20, n_informative=5,
                             flip_y=0.1, random_state=0)       # 10% of labels are noisy
  X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.3, random_state=0)

  print("depth  train  test")
  for depth in [1, 3, 5, None]:
      tree = DecisionTreeClassifier(max_depth=depth, random_state=0).fit(X_tr, y_tr)
      print(f"{str(depth):5}  {tree.score(X_tr, y_tr):.2f}   {tree.score(X_te, y_te):.2f}")

  forest = RandomForestClassifier(n_estimators=200, random_state=0, n_jobs=-1)
  forest.fit(X_tr, y_tr)
  print(f"forest train {forest.score(X_tr, y_tr):.2f} test {forest.score(X_te, y_te):.2f}")
  print("forest 5-fold CV", cross_val_score(forest, X, y, cv=5).mean().round(2))
  top = forest.feature_importances_.argsort()[::-1][:5]
  print("most important features:", sorted(top.tolist()))

  # Unsupervised: k-means has no labels; we pick k by looking at the result
  X_b, _ = make_blobs(n_samples=300, centers=4, cluster_std=1.0, random_state=6)
  for k in [2, 3, 4, 5, 6]:
      km = KMeans(n_clusters=k, n_init=10, random_state=0).fit(X_b)
      print(f"k={k} inertia={km.inertia_:7.0f} silhouette={silhouette_score(X_b, km.labels_):.2f}")

  # Output (scikit-learn 1.9; numbers can differ slightly between versions):
  # depth  train  test
  # 1      0.81   0.77
  # 3      0.86   0.79
  # 5      0.90   0.80
  # None   1.00   0.73
  # forest train 1.00 test 0.87
  # forest 5-fold CV 0.87
  # most important features: [1, 2, 5, 9, 10]
  # k=2 inertia=   4808 silhouette=0.61
  # k=3 inertia=   1795 silhouette=0.67
  # k=4 inertia=    550 silhouette=0.75
  # k=5 inertia=    489 silhouette=0.63
  # k=6 inertia=    432 silhouette=0.53
guided_exercise: >
  Run the script and read the depth table: the training score climbs to 1.00 while the test score peaks
  around depth 5 and then falls. That gap is overfitting. Replace `max_depth=depth` with
  `min_samples_leaf=10` (no depth limit): in our run the tree stopped at depth 7 and scored 0.89 train,
  0.80 test, because a leaf now needs at least 10 rows. Then fit forests with `n_estimators` of 1, 10 and 200
  and print the test score of each (we saw 0.73, 0.84 and 0.87). Finally, for k-means, multiply the first
  column of `X_b` by 100 and cluster again with k=4. Compare the labels with the true blob labels using
  `adjusted_rand_score` (keep the labels from `make_blobs` instead of `_`): ours dropped from 0.99 to 0.78,
  because k-means uses distances and one large column now dominates them.
independent_exercise: >
  On the breast cancer dataset (`load_breast_cancer`), compare a LogisticRegression pipeline, a depth-limited
  DecisionTreeClassifier and a RandomForestClassifier with 5-fold cross-validation using the same `cv` object.
  Print mean and spread for each and say which you would pick and why. Then list the forest's five most important
  features by name and check whether they make sense.
quiz:
  - id: q.mleclass.9
    stem: A tree scores 1.00 on training rows and 0.73 on test rows. What is the best description?
    options: ["Underfitting", "Overfitting: it memorised the training rows, including their noise", "Data leakage", "A good model"]
    answer: 1
    explanation: A big gap between training and test scores is the signature of overfitting. Limit depth or leaf size, or use an ensemble.
  - id: q.mleclass.10
    stem: Why does a random forest usually beat a single deep tree on new data?
    options: ["Each tree is deeper", "Its trees are trained on different samples and features, so their errors differ and averaging their votes cancels much of the noise", "It uses gradient descent", "It needs no training data"]
    answer: 1
    explanation: Each tree overfits differently. The vote keeps what they agree on, which is mostly the real pattern.
  - id: q.mleclass.11
    stem: Why must features usually be scaled before k-means?
    options: ["k-means only accepts values between 0 and 1", "k-means groups points by distance, so a column with a large range dominates the distance", "Scaling chooses k automatically", "It is not needed for k-means"]
    answer: 1
    explanation: Distance adds up squared differences per column. A column measured in larger units outweighs the rest unless you scale.
  - id: q.mleclass.12
    stem: Inertia always falls as k grows. Why can you not just pick the k with the lowest inertia?
    options: ["Low inertia is bad", "With k equal to the number of points inertia is 0, but the clusters mean nothing; look for the elbow and a high silhouette instead", "Inertia only works for k = 2", "k-means ignores inertia"]
    answer: 1
    explanation: More clusters always fit tighter. The elbow, where extra clusters stop helping much, and the silhouette score show a sensible k.
assignment: >
  Write `compare_models(X, y)` that cross-validates a baseline, a logistic regression pipeline and a random
  forest and prints a small table of mean and spread. Run it on two datasets of your choice and add a note on
  where the forest helped and where it did not.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Decision trees and overfitting

A decision tree asks yes/no questions about one feature at a time ("is x1 below 0.2?") and splits the rows
until each leaf is mostly one class. With no limit it keeps splitting until it fits every training row,
including mislabelled ones, so the training score reaches 1.00 while the test score drops. That is
overfitting: learning the noise of these rows rather than the pattern. Limit it with `max_depth` or
`min_samples_leaf`, and choose the limit with cross-validation. Trees need no feature scaling.

## Random forests

A random forest trains many trees, each on a bootstrap sample of the rows and choosing among a random subset of
features at each split. Each tree overfits in its own way; their majority vote is far more stable. More trees
rarely hurt, they only cost time. `feature_importances_` shows which features the splits relied on, which is
useful for a first look but is not proof of cause.

## k-means clustering

k-means needs no labels. It places k centres, assigns each point to its nearest centre, moves each centre to the
mean of its points and repeats until nothing changes. You choose k: inertia (the total squared distance to the
centres) always falls as k grows, so look for the elbow where it stops falling fast, and check the silhouette
score, which is higher when clusters are tight and well separated. Because it uses distances, scale features
first, and set `random_state` and `n_init` so results repeat.
