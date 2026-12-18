#!/usr/bin/env bash
# AetherFlow Android 正式包构建、对齐与签名脚本
# 遵循最小权限原则：不硬编码任何密钥或密码，支持环境变量与交互静默输入。

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ANDROID_DIR="${APP_DIR}/android"
OUTPUT_DIR="${APP_DIR}/dist-native"
KEYSTORE_PATH="${ANDROID_KEYSTORE_PATH:-${HOME}/.aetherflow-keys/aetherflow-release.jks}"
KEY_ALIAS="${ANDROID_KEY_ALIAS:-aetherflow}"
VERSION_LABEL=""
SKIP_WEB_BUILD=0
TEMP_DIR=""

usage() {
  cat <<'EOF'
用法: build_android_release.sh [选项]

选项:
  -v <版本>   输出文件名版本号，如 v1.0.0（默认读取 package.json version）
  -k <路径>   Keystore 文件路径（默认取 ANDROID_KEYSTORE_PATH 或 ~/.aetherflow-keys/aetherflow-release.jks）
  -a <别名>   密钥别名（默认取 ANDROID_KEY_ALIAS 或 aetherflow）
  -o <目录>   输出目录（默认 dist-native）
  -s          跳过前端构建与 cap sync，直接重新打包签名
  -h          显示帮助

环境变量（可选，CI 或自动化场景使用）:
  ANDROID_KEYSTORE_PATH
  ANDROID_KEYSTORE_PASSWORD
  ANDROID_KEY_ALIAS
  ANDROID_KEY_PASSWORD
  ANDROID_HOME / JAVA_HOME
EOF
}

log_info() {
  printf '[INFO] %s\n' "$*"
}

log_error() {
  printf '[ERROR] %s\n' "$*" >&2
}

cleanup() {
  if [ -n "${TEMP_DIR}" ] && [ -d "${TEMP_DIR}" ]; then
    rm -rf "${TEMP_DIR}"
  fi
}

trap cleanup EXIT INT TERM

detect_java_home() {
  if [ -n "${JAVA_HOME:-}" ] && [ -x "${JAVA_HOME}/bin/java" ]; then
    return
  fi
  if [ -d "/usr/local/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home" ]; then
    export JAVA_HOME="/usr/local/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"
    return
  fi
  if [ -d "/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home" ]; then
    export JAVA_HOME="/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"
    return
  fi
}

detect_android_home() {
  if [ -n "${ANDROID_HOME:-}" ] && [ -d "${ANDROID_HOME}" ]; then
    export ANDROID_SDK_ROOT="${ANDROID_HOME}"
    return
  fi
  for candidate in \
    "${HOME}/Library/Android/sdk" \
    "/usr/local/share/android-commandlinetools" \
    "/opt/homebrew/share/android-commandlinetools"; do
    if [ -d "${candidate}/build-tools" ]; then
      export ANDROID_HOME="${candidate}"
      export ANDROID_SDK_ROOT="${candidate}"
      return
    fi
  done
  log_error "未找到 Android SDK，请先设置 ANDROID_HOME"
  exit 1
}

find_build_tools_dir() {
  local latest=""
  latest="$(find "${ANDROID_HOME}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1)"
  if [ -z "${latest}" ] || [ ! -x "${latest}/apksigner" ] || [ ! -x "${latest}/zipalign" ]; then
    log_error "未在 ${ANDROID_HOME}/build-tools 中找到 zipalign / apksigner"
    exit 1
  fi
  printf '%s' "${latest}"
}

resolve_version_label() {
  if [ -n "${VERSION_LABEL}" ]; then
    printf '%s' "${VERSION_LABEL}"
    return
  fi
  local pkg_ver=""
  pkg_ver="$(node -e "console.log(require('${APP_DIR}/package.json').version)" 2>/dev/null || echo '1.0.0')"
  printf 'v%s' "${pkg_ver}"
}

parse_args() {
  while getopts ':v:k:a:o:sh' opt; do
    case "${opt}" in
      v) VERSION_LABEL="${OPTARG}" ;;
      k) KEYSTORE_PATH="${OPTARG}" ;;
      a) KEY_ALIAS="${OPTARG}" ;;
      o) OUTPUT_DIR="${OPTARG}" ;;
      s) SKIP_WEB_BUILD=1 ;;
      h)
        usage
        exit 0
        ;;
      :)
        log_error "选项 -${OPTARG} 缺少参数"
        usage >&2
        exit 2
        ;;
      \?)
        log_error "未知选项: -${OPTARG}"
        usage >&2
        exit 2
        ;;
    esac
  done
}

build_web_and_sync() {
  if [ "${SKIP_WEB_BUILD}" -eq 1 ]; then
    log_info "已跳过 Web 构建与 cap sync"
    return
  fi
  log_info "构建前端资源并同步到 Android 工程..."
  (
    cd "${APP_DIR}"
    ./node_modules/.bin/vue-tsc -b
    ./node_modules/.bin/vite build
    ./node_modules/.bin/cap sync android
  )
}

assemble_release_apk() {
  log_info "执行 Gradle assembleRelease..."
  (
    cd "${ANDROID_DIR}"
    ./gradlew assembleRelease
  )
}

sign_and_verify() {
  local build_tools_dir="$1"
  local version="$2"
  local unsigned_apk="${ANDROID_DIR}/app/build/outputs/apk/release/app-release-unsigned.apk"
  local gradle_signed_apk="${ANDROID_DIR}/app/build/outputs/apk/release/app-release.apk"
  local final_apk="${OUTPUT_DIR}/AetherFlow-${version}.apk"

  mkdir -p "${OUTPUT_DIR}"

  # 若 Gradle 已通过环境变量或 keystore.properties 完成签名，直接校验并输出
  if [ -f "${gradle_signed_apk}" ]; then
    log_info "检测到 Gradle 已签名产物，校验签名..."
    "${build_tools_dir}/apksigner" verify --verbose "${gradle_signed_apk}"
    cp "${gradle_signed_apk}" "${final_apk}"
  else
    if [ ! -f "${unsigned_apk}" ]; then
      log_error "未找到未签名 APK: ${unsigned_apk}"
      exit 1
    fi
    if [ ! -f "${KEYSTORE_PATH}" ]; then
      log_error "未找到签名证书: ${KEYSTORE_PATH}"
      log_error "请先使用 keytool 生成 Keystore，或通过 -k 指定路径。"
      exit 1
    fi

    TEMP_DIR="$(mktemp -d)"
    local aligned_apk="${TEMP_DIR}/aligned.apk"

    log_info "执行 zipalign 4 字节对齐..."
    "${build_tools_dir}/zipalign" -f -p 4 "${unsigned_apk}" "${aligned_apk}"

    log_info "执行 apksigner 签名..."
    if [ -n "${ANDROID_KEYSTORE_PASSWORD:-}" ] && [ -n "${ANDROID_KEY_PASSWORD:-}" ]; then
      "${build_tools_dir}/apksigner" sign \
        --ks "${KEYSTORE_PATH}" \
        --ks-key-alias "${KEY_ALIAS}" \
        --ks-pass "env:ANDROID_KEYSTORE_PASSWORD" \
        --key-pass "env:ANDROID_KEY_PASSWORD" \
        --out "${final_apk}" \
        "${aligned_apk}"
    else
      "${build_tools_dir}/apksigner" sign \
        --ks "${KEYSTORE_PATH}" \
        --ks-key-alias "${KEY_ALIAS}" \
        --out "${final_apk}" \
        "${aligned_apk}"
    fi

    log_info "校验签名完整性..."
    "${build_tools_dir}/apksigner" verify --verbose "${final_apk}"
  fi

  (
    cd "${OUTPUT_DIR}"
    shasum -a 256 "$(basename "${final_apk}")" > "AetherFlow-${version}.apk.sha256"
  )

  log_info "正式签名 APK 已生成: ${final_apk}"
  log_info "SHA-256 校验文件: ${OUTPUT_DIR}/AetherFlow-${version}.apk.sha256"
}

main() {
  parse_args "$@"
  detect_java_home
  detect_android_home
  local build_tools_dir=""
  build_tools_dir="$(find_build_tools_dir)"
  local version=""
  version="$(resolve_version_label)"

  build_web_and_sync
  assemble_release_apk
  sign_and_verify "${build_tools_dir}" "${version}"
}

main "$@"
