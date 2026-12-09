"""Language selection reaches both model prompts and media metadata."""
from pathlib import Path

from cli.src.dubbing_video.config import DubbingConfig, LectureGlossary
from cli.src.dubbing_video.gemini_client import _build_lecture_dubbing_prompt
from cli.src.dubbing_video.gemini_live import _build_live_system_prompt
from cli.src.dubbing_video import media


def test_english_dubbing_prompts():
    config = DubbingConfig(input_video=Path('lecture.mp4'), target_language='English', language_code='en-US')
    assert config.resolved_output_video().name == 'lecture.en.mp4'
    prompt = _build_lecture_dubbing_prompt(0, 1, 60, LectureGlossary(), '', config)
    assert 'English (en-US)' in prompt
    assert 'never Persian' in prompt
    live_prompt = _build_live_system_prompt(config, '')
    assert 'English (en-US)' in live_prompt
    assert 'Iranian university professor' not in live_prompt


def test_default_language_stays_persian():
    config = DubbingConfig(input_video=Path('lecture.mp4'))
    assert config.resolved_output_video().name == 'lecture.fa.mp4'
    assert 'فارسی' in _build_live_system_prompt(config, '')


def test_mux_target_language(monkeypatch, tmp_path):
    calls = []
    monkeypatch.setattr(media, '_run_cmd', lambda args: calls.append(args))
    subtitle = tmp_path / 'lecture.srt'
    subtitle.write_text('1\n00:00:00,000 --> 00:00:01,000\nHello\n')
    media.mux_dubbed_video(Path('source.mp4'), Path('audio.wav'), tmp_path / 'dub.mp4', srt_path=subtitle, language_code='en-US')
    assert calls[0].count('language=en') == 2
    assert 'language=fas' not in calls[0]
