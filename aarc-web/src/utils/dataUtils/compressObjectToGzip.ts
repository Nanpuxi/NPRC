// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

export async function compressObjectToGzip(data: object):Promise<Blob|'notSupported'> {
    if (!('CompressionStream' in window)) {
        return 'notSupported'
    }

    const jsonString = JSON.stringify(data);

    // 创建一个可读流
    const readableStream = new ReadableStream({
        start(controller) {
            controller.enqueue(new TextEncoder().encode(jsonString));
            controller.close();
        }
    });

    // 创建 gzip 压缩流
    const compressionStream = new CompressionStream('gzip');

    // 将可读流通过压缩流进行压缩
    const compressedStream = readableStream.pipeThrough(compressionStream);

    // 用于存储压缩后的数据块
    const chunks: Uint8Array<ArrayBuffer>[] = [];

    // 创建一个 WritableStream 来收集数据
    const writer = new WritableStream({
        write(chunk) {
            // 将数据块添加到数组中
            chunks.push(chunk);
        },
        close() {
            console.log("Compression complete.");
        },
        abort(err) {
            console.error("Compression aborted:", err);
        }
    });

    // 将压缩后的流数据写入自定义的 WritableStream
    await compressedStream.pipeTo(writer);

    // 使用收集到的数据创建 Blob 对象
    const blob = new Blob(chunks, { type: 'application/gzip' });
    if (blob.size === 0) {
        throw new Error('Compressed blob is empty');
    }

    return blob;
}