function LiveClock({ time }: { time: Date }) {
    const hours = time.getHours();
    const minutes = time.getMinutes();
    const seconds = time.getSeconds();
    return `${formatDigit(hours)}:${formatDigit(minutes)}:${formatDigit(seconds)}`;
}

function formatDigit(digit: number): string {
    return digit < 10 ? '0' + digit : digit.toString();
}

export default LiveClock;
