#!/usr/bin/env python3
"""Build the on-device food-vision assets (v0.13).

Model: Microsoft TinyCLIP-ViT-61M-32-Text-29M-LAION400M (MIT licence; commercial use OK).
(Apple's MobileCLIP was tried first: its weights are research-only, so it isn't shipped.)
The phone only runs the image half (int8 MatMul weights, same accuracy as fp32 on our tests).
Food names are turned into vectors here, once, so the phone needs no text model.

Inputs : tools/vision-labels.txt, src/data/foods/home-cooking.js (via node),
         the Hugging Face checkpoint in $TINYCLIP (pytorch_model.bin, config.json, tokenizer.json)
Outputs: assets/vision/food-vision-v2.onnx  (int8 weights, fp32 in/out, 224×224, CLIP normalisation)
         assets/vision/meta.json         (input size, mean/std, logit scale, dims)
         assets/vision/labels.json       ([{n, q, h?, x?, nb?, sm?}])
         assets/vision/text-emb.bin      (int8, N × dims, each row scaled to max |127|)
"""
import json, os, subprocess, sys
import numpy as np
import torch
from transformers import CLIPModel, CLIPTokenizerFast, CLIPVisionModelWithProjection

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CKPT = os.environ.get('TINYCLIP', '/home/claude/dl/tiny/TinyCLIP-ViT-61M-32-Text-29M-LAION400M')
OUT = os.path.join(ROOT, 'assets', 'vision')
os.makedirs(OUT, exist_ok=True)

labels = []
for line in open(os.path.join(ROOT, 'tools', 'vision-labels.txt')):
    line = line.strip()
    if not line or line.startswith('#'):
        continue
    if line.startswith('!'):
        labels.append({'n': line[1:].strip(), 'q': '', 'x': 1})
        continue
    name, _, q = line.partition('|')
    labels.append({'n': name.strip(), 'q': (q or name).strip()})

home = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
    "import { HOME_DISHES } from './src/data/foods/home-cooking.js'; console.log(JSON.stringify(HOME_DISHES.map(d => ({ key: d.key, name: d.name }))))"], cwd=ROOT))
seen = {l['n'].lower() for l in labels}
for d in home:
    nm = d['name'].replace(' (', ', ').replace(')', '')
    if nm.lower() in seen:  # same name in the list: it means the home dish
        for l in labels:
            if l['n'].lower() == nm.lower():
                l['h'] = d['key']
        continue
    labels.append({'n': d['name'], 'q': d['name'], 'h': d['key']})
    seen.add(nm.lower())

model = CLIPModel.from_pretrained(CKPT).eval()
tok = CLIPTokenizerFast.from_pretrained(CKPT)
SCALE = float(model.logit_scale.exp())

def embed(texts):
    with torch.no_grad():
        t = tok(texts, padding=True, truncation=True, max_length=77, return_tensors='pt')
        e = model.get_text_features(**t)
        e = e if torch.is_tensor(e) else e.pooler_output
    e = e.numpy()
    return e / np.linalg.norm(e, axis=1, keepdims=True)

FAMILY = float(os.environ.get('FAMILY', '0.88'))
SIMILAR = 0.84
FOOD_T = ['a photo of {}, a type of food.', 'a close-up photo of {} on a plate.', 'a photo of a serving of {}.']
NEG_T = ['a photo of {}.', 'a close-up photo of {}.', 'a blurry photo of {}.']
E = None
for k in range(3):
    texts = [(NEG_T if l.get('x') else FOOD_T)[k].format(l['n'].lower()) for l in labels]
    e = embed(texts)
    E = e if E is None else E + e
E /= np.linalg.norm(E, axis=1, keepdims=True)
# A generic name that means the same as one of the home dishes resolves to the home dish
# (so "pork chops" logs the Fried pork chop with its real portion).
KEEP_SEPARATE = {'sausage links', 'fried chicken breast', 'chicken thigh', 'chicken drumstick', 'creamed corn', 'fried chicken sandwich'}
hidx = [i for i, l in enumerate(labels) if l.get('h')]
for i, l in enumerate(labels):
    if l.get('h') or l.get('x') or l['n'] in KEEP_SEPARATE:
        continue
    sims = E[hidx] @ E[i]
    k = int(np.argmax(sims))
    if sims[k] > 0.935:
        l['h'] = labels[hidx[k]]['h']
        print(f"  {l['n']!r} -> home {labels[hidx[k]]['n']!r} ({sims[k]:.2f})")
# Neighbours: names close enough that the camera can't reliably tell them apart
# (chicken thigh / leg, boxed vs baked mac and cheese, the same home dish). When finding
# foods a name's score includes its neighbours' (no chaining), and neighbours are
# never listed twice. They become one-tap swaps instead.
S = E @ E.T
keyOf = [l.get('h') or (l['q'] or l['n']).lower() for l in labels]
for i, l in enumerate(labels):
    if l.get('x'):
        continue
    nb = [j for j in range(len(labels)) if j != i and not labels[j].get('x') and (keyOf[i] == keyOf[j] or S[i, j] > FAMILY)]
    if nb:
        l['nb'] = nb
    sm = [j for j in range(len(labels)) if j != i and j not in nb and not labels[j].get('x') and S[i, j] > SIMILAR]
    if sm:
        l['sm'] = sm  # similar enough not to suggest both
print('avg neighbours', round(sum(len(l.get('nb', [])) for l in labels) / len(labels), 2))
q = np.round(E / np.abs(E).max(axis=1, keepdims=True) * 127).astype(np.int8)
q.tofile(os.path.join(OUT, 'text-emb.bin'))
json.dump(labels, open(os.path.join(OUT, 'labels.json'), 'w'), separators=(',', ':'))

DIMS = E.shape[1]
json.dump({'model': 'TinyCLIP-ViT-61M-32-Text-29M-LAION400M', 'licence': 'MIT', 'size': 224,
           'mean': [0.48145466, 0.4578275, 0.40821073], 'std': [0.26862954, 0.26130258, 0.27577711],
           'scale': round(SCALE, 3), 'dims': DIMS, 'file': 'food-vision-v2.onnx'}, open(os.path.join(OUT, 'meta.json'), 'w'))
dst = os.path.join(OUT, 'food-vision-v2.onnx')
if not os.path.exists(dst):
    class Wrap(torch.nn.Module):
        def __init__(self, m): super().__init__(); self.m = m
        def forward(self, x): return self.m(pixel_values=x).image_embeds
    vm = CLIPVisionModelWithProjection.from_pretrained(CKPT).eval()
    tmp = dst + '.fp32'
    torch.onnx.export(Wrap(vm), torch.zeros(1, 3, 224, 224), tmp, input_names=['pixel_values'], output_names=['image_embeds'], opset_version=17, dynamo=False)
    from onnxruntime.quantization import quantize_dynamic, QuantType
    quantize_dynamic(tmp, dst, weight_type=QuantType.QInt8, per_channel=True, op_types_to_quantize=['MatMul', 'Gemm'])
    os.remove(tmp)
print(len(labels), 'labels;', sum(1 for l in labels if l.get('x')), 'not-food;', sum(1 for l in labels if l.get('h')), 'home dishes')
print({f: os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)})
