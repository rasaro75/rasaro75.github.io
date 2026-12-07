#!/usr/bin/env python3
"""Checks that every voice command word is in each language's Vosk model.

A word missing from a model's vocabulary is dropped from the recognizer's word
list with only a log warning, so that command can never be recognized in that
language, however well it is spoken. This script loads each model with the
app's voice words (collected by scripts/export-voice-words.mjs) and reports the
words Vosk ignores.

Setup (once):
    pip install vosk

Usage:
    python3 scripts/check_voice_words.py MODELS_DIR [--lang de fr ...]

MODELS_DIR holds the model files as served by the website (the names below),
either as the original .zip / .tar.gz archives or already extracted. Archives
are extracted once into MODELS_DIR/.extracted/.

Exit status is 1 if any word is missing, so it can run before a release.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import zipfile

# Model files per language, as loaded by App.vue (initVosk)
MODELS = {
    'en': 'model.tar.gz',
    'de': 'vosk-model-small-de-0.15.zip',
    'fr': 'vosk-model-small-fr-0.22.zip',
    'it': 'vosk-model-small-it-0.22.zip',
    'es': 'vosk-model-small-es-0.42.zip',
    'pt': 'vosk-model-small-pt-0.3.zip',
}

# English words that are expected to be missing in other languages: the startup
# list "test dog cat" in StartASRView only warms up the recognizer.
EXPECTED = {'test', 'dog', 'cat'}

# Words expected to be missing in one language only. The French and Portuguese
# models have no "foxtrot"; RecognizerDemoView hides it there and "fox" is used.
EXPECTED_BY_LANG = {'fr': {'foxtrot'}, 'pt': {'foxtrot'}}

HERE = os.path.dirname(os.path.abspath(__file__))

# Runs in a separate process so Vosk's C++ log output (stderr) can be read.
CHECK = r'''
import json, sys, vosk
vosk.SetLogLevel(0)
model = vosk.Model(sys.argv[1])
with open(sys.argv[2], encoding='utf-8') as f:
    words = json.load(f)
# ensure_ascii=False: Vosk reads the grammar as UTF-8 text and does not decode
# \uXXXX escapes, so "alem\u00e1n" would be looked up literally.
vosk.KaldiRecognizer(model, 16000, json.dumps(words + ["[unk]"], ensure_ascii=False))
print("OK")
'''


def export_words():
    out = subprocess.run(['node', os.path.join(HERE, 'export-voice-words.mjs')],
                         capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def model_root(path):
    """The folder to give Vosk. Newer models keep the acoustic model in am/
    (am/final.mdl); older ones, such as vosk-model-small-pt-0.3, have
    final.mdl directly in the model folder. Vosk accepts both layouts."""
    for dirpath, dirnames, filenames in os.walk(path):
        if 'am' in dirnames and os.path.isfile(os.path.join(dirpath, 'am', 'final.mdl')):
            return dirpath
        if 'final.mdl' in filenames and os.path.basename(dirpath) != 'am':
            return dirpath
    return None


def locate_model(models_dir, filename):
    archive = os.path.join(models_dir, filename)
    stem = re.sub(r'\.(zip|tar\.gz)$', '', filename)
    for candidate in (os.path.join(models_dir, stem), os.path.join(models_dir, '.extracted', stem)):
        if os.path.isdir(candidate) and model_root(candidate):
            return model_root(candidate)
    if not os.path.isfile(archive):
        return None
    target = os.path.join(models_dir, '.extracted', stem)
    os.makedirs(target, exist_ok=True)
    print(f'  extracting {filename} ...', flush=True)
    if filename.endswith('.zip'):
        with zipfile.ZipFile(archive) as z:
            z.extractall(target)
    else:
        with tarfile.open(archive) as t:
            t.extractall(target)
    return model_root(target)


def missing_words(model_dir, words):
    with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False, encoding='utf-8') as f:
        json.dump(words, f)
        word_file = f.name
    try:
        run = subprocess.run([sys.executable, '-c', CHECK, model_dir, word_file],
                             capture_output=True, text=True, encoding='utf-8', errors='replace',
                             env={**os.environ, 'PYTHONIOENCODING': 'utf-8'})
    finally:
        os.unlink(word_file)
    if run.returncode != 0 or 'OK' not in run.stdout:
        raise RuntimeError(run.stderr.strip()[-1500:] or 'Vosk failed without a message')
    return re.findall(r"missing in vocabulary: '([^']*)'", run.stderr)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('models_dir')
    parser.add_argument('--lang', nargs='*', choices=sorted(MODELS), help='only these languages')
    parser.add_argument('--try', dest='try_words', nargs='+', metavar='WORD',
                        help='check these candidate words instead of the app\'s word lists, '
                             'e.g. --lang es --try reconocimiento reconocedor')
    args = parser.parse_args()

    try:
        import vosk  # noqa: F401
    except ImportError:
        sys.exit('Vosk is not installed. Run: pip install vosk')

    words_by_lang = {} if args.try_words else export_words()
    problems = 0
    for lang in args.lang or sorted(MODELS):
        print(f'\n[{lang}] {MODELS[lang]}')
        model_dir = locate_model(args.models_dir, MODELS[lang])
        if not model_dir:
            print(f'  model not found in {args.models_dir}, skipped')
            continue
        if args.try_words:
            words = [w.lower() for w in args.try_words]
            missing = set(missing_words(model_dir, words))
            for w in words:
                print(f'    {"MISSING" if w in missing else "ok     "}  {w}')
            continue
        entries = words_by_lang[lang]
        try:
            missing = missing_words(model_dir, sorted(entries))
        except RuntimeError as e:
            print(f'  could not load the model:\n  {e}')
            problems += 1
            continue
        expected_here = EXPECTED_BY_LANG.get(lang, set())
        real = [w for w in missing
                if not (set(entries.get(w, [])) & EXPECTED) and w not in expected_here]
        print(f'  {len(entries)} voice words checked, {len(real)} missing from the model')
        for w in real:
            info = entries.get(w, [])
            english = info[0] if info else '?'
            where = ', '.join(info[1:3])
            print(f'    "{w}"  (English "{english}")  {where}')
        problems += len(real)

    print('\nAll voice words are in their models.' if not problems else f'\n{problems} problem(s) found.')
    sys.exit(1 if problems else 0)


if __name__ == '__main__':
    main()
