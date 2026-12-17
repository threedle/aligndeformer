# AlignDeformer: Learning Aligned Deformation Spaces for 3D Shapes

*[Dale Decatur](https://ddecatur.github.io/), [Honglin Chen](https://honglin-c.github.io/), [Karran Pandey](https://karranpandey.github.io/), [Anna Frühstück](https://afruehstueck.github.io/), [Rana Hanocka](https://people.cs.uchicago.edu/~ranahanocka/), [Niloy J. Mitra](http://www0.cs.ucl.ac.uk/staff/n.mitra/index.html), [Paul Guerrero](https://paulguerrero.net/)*

<a href="https://threedle.github.io/aligndeformer/"><img src="https://img.shields.io/website?down_color=lightgrey&down_message=offline&label=Project%20Page&up_color=lightgreen&up_message=online&url=https%3A//threedle.github.io/aligndeformer" height=22></a>
<a href="https://arxiv.org/abs/2612.26059"><img src="https://img.shields.io/badge/arXiv-AlignDeformer-b31b1b.svg" height=22></a>

![AlignDeformer](https://github.com/threedle/aligndeformer/raw/site/assets/teaser/teaser.gif)

### Abstract
*Current 3D generators simplify the creation of high-quality assets, but deforming them remains difficult: a deformation found on one shape cannot be directly reused on another. We introduce AlignDeformer, a feed-forward model that learns aligned deformation spaces: per-shape spaces of plausible deformations whose coordinates are shared; one deformation code produces analogous deformations on new shapes both within and across categories. Our key insight is to encode the deformation, not the deformed shape: codes are relative to a base shape, and a decoder, conditioned on a target shape, maps them to target deformation fields. Semantic alignment emerges on its own, even though every training pair shows two poses of the same shape and we use no correspondences, rigs/skeletons, or semantic labels. The resultant spaces are dense, codes transfer between shapes, and can be scaled or composed near the origin, enabling fast motion transfer, variation exploration, text-driven sliders, and drag-based editing. AlignDeformer is the only evaluated representation that is aligned: its alignment within a category is preferred by humans and VLMs roughly two to three times as often as baselines and cross-category roughly 10 times as often. It also improves deformation space interpretability while maintaining reconstruction accuracy.*

## Code
Code coming soon.

## Citation
```
@article{decatur2026aligndeformer,
  title   = {AlignDeformer: Learning Aligned Deformation Spaces for 3D Shapes},
  author  = {Decatur, Dale and Chen, Honglin and Pandey, Karran and Fr{\"u}hst{\"u}ck, Anna and
             Hanocka, Rana and Mitra, Niloy J. and Guerrero, Paul},
  journal = {arXiv preprint arXiv:2612.26059},
  year    = {2026}
}
```
